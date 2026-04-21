"""语音转文字编排：下载 wav -> 提交 vp -> 等待 -> 取转写 -> 缓存。"""

from __future__ import annotations

from pathlib import Path
import tempfile

from wxd.cache import TranscriptCache, sha256_file
from wxd.types import Message
from wxd.vp import VoicePipelineClient
from wxd.weflow import WeFlowClient


VP_TRANSCRIBE_MODE = "fast"


class VoiceTranscriber:
    def __init__(
        self,
        weflow: WeFlowClient,
        vp: VoicePipelineClient,
        cache: TranscriptCache,
    ):
        self._weflow = weflow
        self._vp = vp
        self._cache = cache

    def transcribe(self, msg: Message) -> str | None:
        if not msg.is_voice or not msg.media_url:
            return None

        with tempfile.TemporaryDirectory(prefix="wxd_voice_") as tmp:
            tmp_path = Path(tmp) / f"voice_{msg.local_id}.wav"
            self._weflow.download_media(msg.media_url, tmp_path)
            wav_sha = sha256_file(tmp_path)

            cached = self._cache.get(msg.local_id, wav_sha)
            if cached is not None:
                return cached

            job_id, _ = self._vp.submit_audio(
                tmp_path,
                topic=f"wx_voice_{msg.local_id}",
                mode=VP_TRANSCRIBE_MODE,
            )
            self._vp.wait_for_completion(job_id)
            text = self._vp.fetch_transcript(job_id).strip()

        self._cache.set(msg.local_id, wav_sha, text)
        return text

    def transcribe_all(self, messages: list[Message]) -> dict[int, str]:
        out: dict[int, str] = {}
        for msg in messages:
            if not msg.is_voice:
                continue
            text = self.transcribe(msg)
            if text is not None:
                out[msg.local_id] = text
        return out
