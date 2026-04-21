"""转写结果缓存。key=(local_id, wav_sha256)，value=transcript text。"""

from __future__ import annotations

import hashlib
from pathlib import Path
import sqlite3


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


class TranscriptCache:
    def __init__(self, cache_dir: Path):
        cache_dir.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(cache_dir / "transcripts.db")
        self._db.execute(
            """
            CREATE TABLE IF NOT EXISTS transcripts (
                local_id INTEGER NOT NULL,
                wav_sha  TEXT NOT NULL,
                text     TEXT NOT NULL,
                PRIMARY KEY (local_id, wav_sha)
            )
            """
        )
        self._db.commit()

    def close(self) -> None:
        self._db.close()

    def get(self, local_id: int, wav_sha: str) -> str | None:
        row = self._db.execute(
            "SELECT text FROM transcripts WHERE local_id = ? AND wav_sha = ?",
            (local_id, wav_sha),
        ).fetchone()
        return row[0] if row else None

    def set(self, local_id: int, wav_sha: str, text: str) -> None:
        self._db.execute(
            "INSERT OR REPLACE INTO transcripts (local_id, wav_sha, text) VALUES (?, ?, ?)",
            (local_id, wav_sha, text),
        )
        self._db.commit()
