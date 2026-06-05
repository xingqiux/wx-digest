"""voice-pipeline HTTP API 客户端（端口 8000）。

参考实现：voice-pipeline `src/vp/cli/main.py:325-461`。
"""

from __future__ import annotations

from pathlib import Path
import time
from typing import Any

import httpx


TERMINAL_STATUSES = {"completed", "failed", "partial"}


class VPError(RuntimeError):
    pass


class VoicePipelineClient:
    def __init__(self, base_url: str, *, timeout: float = 1800.0):
        self._client = httpx.Client(base_url=base_url, timeout=timeout)
        self._completed_jobs: set[str] = set()

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> VoicePipelineClient:
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def submit_audio(
        self,
        wav_path: Path,
        *,
        topic: str,
        mode: str = "fast",
    ) -> tuple[str, str]:
        with wav_path.open("rb") as handle:
            files = [
                ("file", (wav_path.name, handle, _guess_audio_content_type(wav_path))),
            ]
            data = {"topic": topic, "mode": mode, "priority": "normal"}
            response = self._client.post("/api/jobs", files=files, data=data)
        payload = self._parse_json(response)
        if payload.get("status") == "completed":
            self._completed_jobs.add(payload["job_id"])
        return payload["job_id"], payload["recording_id"]

    def wait_for_completion(
        self,
        job_id: str,
        *,
        poll_interval: float = 1.0,
        timeout: float = 600.0,
    ) -> dict[str, Any]:
        deadline = time.monotonic() + timeout
        if job_id in self._completed_jobs:
            return {"job_id": job_id, "status": "completed"}
        while True:
            response = self._client.get(f"/api/jobs/{job_id}")
            payload = self._parse_json(response)
            status = str(payload.get("status", "unknown"))
            if status in TERMINAL_STATUSES:
                if status != "completed":
                    raise VPError(f"voice-pipeline job {job_id} ended with status={status}")
                return payload
            if time.monotonic() > deadline:
                raise VPError(f"voice-pipeline job {job_id} timed out (last status={status})")
            time.sleep(poll_interval)

    def fetch_transcript(self, job_id: str, artifact: str = "interim/transcript_local.txt") -> str:
        response = self._client.get(f"/api/jobs/{job_id}/artifacts/{artifact}")
        if response.status_code == 404:
            raise VPError(f"voice-pipeline artifact not found: {artifact}")
        if not response.is_success:
            raise VPError(f"voice-pipeline GET artifact HTTP {response.status_code}")
        return response.text

    @staticmethod
    def _parse_json(response: httpx.Response) -> dict[str, Any]:
        try:
            payload = response.json()
        except ValueError as exc:
            raise VPError(f"voice-pipeline returned non-JSON ({response.status_code})") from exc
        if response.is_success:
            if not isinstance(payload, dict):
                raise VPError(f"voice-pipeline returned non-object payload: {payload!r}")
            return payload
        message = payload.get("message") if isinstance(payload, dict) else None
        raise VPError(message or f"voice-pipeline HTTP {response.status_code}")


def _guess_audio_content_type(path: Path) -> str:
    suffix = path.suffix.lower()
    return {
        ".wav": "audio/wav",
        ".m4a": "audio/mp4",
        ".mp4": "audio/mp4",
        ".mp3": "audio/mpeg",
        ".flac": "audio/flac",
    }.get(suffix, "application/octet-stream")
