"""读取 .env 中的服务地址与凭据。"""

from __future__ import annotations

from dataclasses import dataclass
import os
from pathlib import Path

from dotenv import load_dotenv


@dataclass(slots=True)
class Settings:
    weflow_base_url: str
    weflow_token: str
    vp_base_url: str
    vp_default_mode: str
    cache_dir: Path


def load_settings(env_file: Path | None = None) -> Settings:
    if env_file is not None:
        load_dotenv(env_file)
    else:
        load_dotenv()

    cache_dir = Path(os.environ.get("CACHE_DIR", "~/.cache/wx-digest")).expanduser()
    return Settings(
        weflow_base_url=os.environ.get("WEFLOW_BASE_URL", "http://127.0.0.1:5031").rstrip("/"),
        weflow_token=os.environ.get("WEFLOW_TOKEN", ""),
        vp_base_url=os.environ.get("VP_BASE_URL", "http://127.0.0.1:8000").rstrip("/"),
        vp_default_mode=os.environ.get("VP_DEFAULT_MODE", "fast"),
        cache_dir=cache_dir,
    )
