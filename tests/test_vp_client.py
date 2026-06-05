"""voice-pipeline 客户端：模拟提交、轮询、取产物。"""

from __future__ import annotations

from pathlib import Path

import httpx
import pytest
import respx

from wxd.vp import VoicePipelineClient, VPError, _guess_audio_content_type


BASE = "http://test-vp"


def test_guess_audio_content_type():
    assert _guess_audio_content_type(Path("a.wav")) == "audio/wav"
    assert _guess_audio_content_type(Path("a.m4a")) == "audio/mp4"
    assert _guess_audio_content_type(Path("a.mp3")) == "audio/mpeg"
    assert _guess_audio_content_type(Path("a.bin")) == "application/octet-stream"


@respx.mock
def test_submit_audio(tmp_path: Path):
    wav = tmp_path / "voice_1.wav"
    wav.write_bytes(b"RIFF....fakewav....")

    respx.post(f"{BASE}/api/jobs").mock(
        return_value=httpx.Response(
            201,
            json={
                "job_id": "job-123",
                "recording_id": "20260420_wx_voice_1",
                "status": "pending",
                "status_url": "/api/jobs/job-123",
                "events_url": "/api/jobs/job-123/events",
            },
        )
    )
    with VoicePipelineClient(BASE) as client:
        job_id, rec_id = client.submit_audio(wav, topic="wx_voice_1")
    assert job_id == "job-123"
    assert rec_id.startswith("2026")


@respx.mock
def test_submit_audio_tracks_synchronous_completion(tmp_path: Path):
    wav = tmp_path / "voice_1.wav"
    wav.write_bytes(b"RIFF....fakewav....")

    respx.post(f"{BASE}/api/jobs").mock(
        return_value=httpx.Response(
            201,
            json={
                "job_id": "job-123",
                "recording_id": "20260420_wx_voice_1",
                "status": "completed",
                "status_url": "/api/jobs/job-123",
                "events_url": "/api/jobs/job-123/events",
            },
        )
    )
    with VoicePipelineClient(BASE) as client:
        job_id, _ = client.submit_audio(wav, topic="wx_voice_1")
        result = client.wait_for_completion(job_id, poll_interval=0.0)
    assert result["status"] == "completed"


@respx.mock
def test_wait_for_completion_polls():
    route = respx.get(f"{BASE}/api/jobs/job-123")
    route.side_effect = [
        httpx.Response(200, json={"job_id": "job-123", "status": "running"}),
        httpx.Response(200, json={"job_id": "job-123", "status": "completed"}),
    ]
    with VoicePipelineClient(BASE) as client:
        result = client.wait_for_completion("job-123", poll_interval=0.0)
    assert result["status"] == "completed"


@respx.mock
def test_wait_for_completion_failure_raises():
    respx.get(f"{BASE}/api/jobs/job-x").mock(
        return_value=httpx.Response(200, json={"job_id": "job-x", "status": "failed"})
    )
    with VoicePipelineClient(BASE) as client, pytest.raises(VPError):
        client.wait_for_completion("job-x", poll_interval=0.0)


@respx.mock
def test_fetch_transcript():
    respx.get(f"{BASE}/api/jobs/job-123/artifacts/interim/transcript_local.txt").mock(
        return_value=httpx.Response(200, text="speaker_01: 你好\n")
    )
    with VoicePipelineClient(BASE) as client:
        text = client.fetch_transcript("job-123")
    assert "你好" in text
