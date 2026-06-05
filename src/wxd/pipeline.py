"""会话导出主流程。"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

from wxd.cache import TranscriptCache
from wxd.config import Settings
from wxd.formatters import markdown as markdown_formatter
from wxd.transcribe import VoiceTranscriber
from wxd.types import Message
from wxd.vp import VoicePipelineClient
from wxd.weflow import WeFlowClient


@dataclass(slots=True)
class ExportResult:
    out_path: Path
    total_messages: int
    voice_messages: int
    image_messages: int
    transcribed: int


def export_session(
    settings: Settings,
    *,
    talker: str,
    out_path: Path,
    start: str | None = None,
    end: str | None = None,
    transcribe: bool = False,
    progress_cb=None,
) -> ExportResult:
    with WeFlowClient(settings.weflow_base_url, settings.weflow_token) as weflow:
        talker_display = _resolve_talker_display(weflow, talker)
        member_lookup = _build_member_lookup(weflow, talker)

        messages: list[Message] = list(
            weflow.iter_messages(talker, start=start, end=end, include_voice=transcribe, include_image=True)
        )

        voice_msgs = [m for m in messages if m.is_voice]
        image_msgs = [m for m in messages if m.is_image]
        transcribed_count = 0

        _download_images(weflow, image_msgs, out_path)

        if transcribe and voice_msgs:
            cache = TranscriptCache(settings.cache_dir)
            try:
                with VoicePipelineClient(settings.vp_base_url) as vp:
                    transcriber = VoiceTranscriber(weflow, vp, cache)
                    for index, msg in enumerate(voice_msgs, start=1):
                        if progress_cb:
                            progress_cb(index, len(voice_msgs), msg.local_id)
                        text = transcriber.transcribe(msg)
                        if text:
                            msg.transcribed_text = text
                            transcribed_count += 1
            finally:
                cache.close()

        markdown_formatter.write(
            messages,
            out_path,
            talker=talker,
            talker_display=talker_display,
            start=start,
            end=end,
            member_lookup=member_lookup,
        )

    return ExportResult(
        out_path=out_path,
        total_messages=len(messages),
        voice_messages=len(voice_msgs),
        image_messages=len(image_msgs),
        transcribed=transcribed_count,
    )


def _download_images(weflow: WeFlowClient, image_msgs: list[Message], out_path: Path) -> None:
    assets_dir = out_path.with_suffix("")
    assets_dir = assets_dir.parent / f"{assets_dir.name}.assets"
    for msg in image_msgs:
        if not msg.media_url:
            continue
        suffix = _image_suffix(msg)
        filename = f"image_{msg.local_id}{suffix}"
        dest = assets_dir / filename
        weflow.download_media(msg.media_url, dest)
        msg.media_markdown_path = f"{assets_dir.name}/{filename}"


def _image_suffix(msg: Message) -> str:
    filename = msg.media_file_name or Path(urlparse(msg.media_url or "").path).name
    suffix = Path(filename).suffix.lower()
    if suffix in {".jpg", ".jpeg", ".png", ".gif", ".webp"}:
        return suffix
    return ".jpg"


def _resolve_talker_display(weflow: WeFlowClient, talker: str) -> str:
    sessions = weflow.list_sessions()
    for session in sessions:
        if session.username == talker:
            return session.display_name or talker
    contacts = weflow.list_contacts()
    for contact in contacts:
        if contact.username == talker:
            return contact.display_name or contact.remark or contact.nickname or talker
    return talker


def _build_member_lookup(weflow: WeFlowClient, talker: str) -> dict[str, str]:
    if not talker.endswith("@chatroom"):
        return {}
    members = weflow.list_group_members(talker)
    lookup: dict[str, str] = {}
    for member in members:
        wxid = member.get("wxid")
        if not isinstance(wxid, str):
            continue
        name = (
            member.get("groupNickname")
            or member.get("remark")
            or member.get("displayName")
            or member.get("nickname")
            or wxid
        )
        lookup[wxid] = name
    return lookup
