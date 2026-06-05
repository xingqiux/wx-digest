"""Markdown 输出。聊天记录按时间升序分章，语音转写内联、去掉 ASR 时间戳/speaker 标记。"""

from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path

from wxd.types import Message


WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]

_SPEAKER_TAG_RE = re.compile(r"\[\d{2}:\d{2}(?::\d{2})?\]\s*SPEAKER_\d+:\s*")


def render(
    messages: list[Message],
    *,
    talker: str,
    talker_display: str,
    start: str | None,
    end: str | None,
    member_lookup: dict[str, str] | None = None,
) -> str:
    member_lookup = member_lookup or {}
    ordered = sorted(messages, key=lambda m: (m.create_time, m.local_id))
    lines: list[str] = []
    lines.append(f"# 微信会话：{talker_display} ({talker})")
    if start or end:
        lines.append(f"> 导出区间：{start or '—'} ~ {end or '—'}，共 {len(ordered)} 条")
    else:
        lines.append(f"> 共 {len(ordered)} 条")
    lines.append("")

    last_date: str | None = None
    for msg in ordered:
        when = datetime.fromtimestamp(msg.create_time)
        date_key = when.strftime("%Y-%m-%d")
        if date_key != last_date:
            lines.append(f"## {date_key} {WEEKDAYS[when.weekday()]}")
            lines.append("")
            last_date = date_key

        sender = "我" if msg.is_send else _resolve_sender(msg, member_lookup)
        time_str = when.strftime("%H:%M")
        lines.append(f"**{time_str}** {sender}")
        lines.append(_format_body(msg))
        lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def write(
    messages: list[Message],
    out_path: Path,
    *,
    talker: str,
    talker_display: str,
    start: str | None,
    end: str | None,
    member_lookup: dict[str, str] | None = None,
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        render(
            messages,
            talker=talker,
            talker_display=talker_display,
            start=start,
            end=end,
            member_lookup=member_lookup,
        ),
        encoding="utf-8",
    )


def _resolve_sender(msg: Message, member_lookup: dict[str, str]) -> str:
    sender = msg.sender_username
    if not sender:
        return "对方"
    if sender in member_lookup:
        return member_lookup[sender]
    return sender


def _format_body(msg: Message) -> str:
    if msg.is_image:
        if msg.media_markdown_path:
            return f"![图片]({msg.media_markdown_path})"
        return "[图片]"
    if msg.is_voice:
        if msg.transcribed_text:
            return f"🎤 {_clean_transcript(msg.transcribed_text)}"
        return "🎤 [语音消息 - 未转写]"
    text = (msg.content or "").strip()
    if not text:
        return "[空消息]"
    return text


def _clean_transcript(text: str) -> str:
    """去掉 voice-pipeline 转写产物里的 `[00:00] SPEAKER_00:` 这类说话人标记。"""
    cleaned = _SPEAKER_TAG_RE.sub("", text)
    return " ".join(line.strip() for line in cleaned.splitlines() if line.strip())
