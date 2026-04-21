"""转写缓存：sqlite 读写。"""

from __future__ import annotations

from pathlib import Path

from wxd.cache import TranscriptCache, sha256_file


def test_sha256_file(tmp_path: Path):
    target = tmp_path / "a.wav"
    target.write_bytes(b"abc")
    sha = sha256_file(target)
    assert sha == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"


def test_cache_set_then_get(tmp_path: Path):
    cache = TranscriptCache(tmp_path / "cache")
    try:
        assert cache.get(1, "deadbeef") is None
        cache.set(1, "deadbeef", "你好世界")
        assert cache.get(1, "deadbeef") == "你好世界"
        cache.set(1, "deadbeef", "更新后")
        assert cache.get(1, "deadbeef") == "更新后"
        assert cache.get(2, "deadbeef") is None
    finally:
        cache.close()
