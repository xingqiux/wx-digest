"""Markdown formatter：渲染产物结构。"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

from wxd.formatters import markdown as fmt
from wxd.types import Message


def _ts(year: int, month: int, day: int, hour: int = 10, minute: int = 0) -> int:
    return int(datetime(year, month, day, hour, minute).timestamp())


def test_render_basic_dialogue(tmp_path: Path):
    msgs = [
        Message(localId=1, localType=1, createTime=_ts(2026, 4, 15, 10, 32),
                isSend=0, senderUsername="wxid_a", content="你好"),
        Message(localId=2, localType=34, createTime=_ts(2026, 4, 15, 10, 33),
                isSend=0, senderUsername="wxid_a",
                mediaUrl="http://x/voice_2.wav"),
        Message(localId=3, localType=1, createTime=_ts(2026, 4, 15, 10, 35),
                isSend=1, content="收到"),
    ]
    msgs[1].transcribed_text = "明天下午三点开会"

    out = tmp_path / "out.md"
    fmt.write(
        msgs,
        out,
        talker="wxid_a",
        talker_display="张三",
        start="20260415",
        end="20260415",
        member_lookup={"wxid_a": "张三"},
    )
    text = out.read_text(encoding="utf-8")
    assert "# 微信会话：张三 (wxid_a)" in text
    assert "## 2026-04-15" in text
    assert "**10:32** 张三" in text
    assert "\n你好\n" in text
    assert "🎤 明天下午三点开会" in text
    assert "**10:35** 我" in text
    assert "> 你好" not in text          # 正文不再带 markdown 引用前缀


def test_voice_without_transcript_shows_placeholder():
    msg = Message(localId=9, localType=34, createTime=_ts(2026, 1, 1),
                  isSend=0, senderUsername="wxid_b",
                  mediaUrl="http://x/voice_9.wav")
    rendered = fmt.render([msg], talker="wxid_b", talker_display="李四",
                          start=None, end=None)
    assert "[语音消息 - 未转写]" in rendered


def test_voice_transcript_strips_speaker_tags():
    msg = Message(localId=10, localType=34, createTime=_ts(2026, 1, 2),
                  isSend=0, senderUsername="wxid_c")
    msg.transcribed_text = "[00:00] SPEAKER_00: 哎你好\n[00:05] SPEAKER_00: 我想问一下"
    rendered = fmt.render([msg], talker="wxid_c", talker_display="王五",
                          start=None, end=None)
    assert "🎤 哎你好 我想问一下" in rendered
    assert "SPEAKER_" not in rendered
    assert "[00:00]" not in rendered


def test_image_message_renders_markdown_image():
    msg = Message(localId=11, localType=3, createTime=_ts(2026, 1, 2),
                  isSend=1, content="[图片]", mediaType="image")
    msg.media_markdown_path = "out.assets/image_11.jpg"
    rendered = fmt.render([msg], talker="wxid_c", talker_display="王五",
                          start=None, end=None)
    assert "![图片](out.assets/image_11.jpg)" in rendered


def test_messages_sorted_chronologically():
    # 故意乱序，render 应按时间升序输出
    msgs = [
        Message(localId=3, localType=1, createTime=_ts(2026, 4, 15, 12, 0), content="午"),
        Message(localId=1, localType=1, createTime=_ts(2026, 4, 15, 9, 0), content="晨"),
        Message(localId=2, localType=1, createTime=_ts(2026, 4, 15, 10, 0), content="上"),
    ]
    rendered = fmt.render(msgs, talker="x", talker_display="x", start=None, end=None)
    assert rendered.index("晨") < rendered.index("上") < rendered.index("午")


def test_date_section_breaks():
    msgs = [
        Message(localId=1, localType=1, createTime=_ts(2026, 4, 15), content="day1"),
        Message(localId=2, localType=1, createTime=_ts(2026, 4, 16), content="day2"),
    ]
    rendered = fmt.render(msgs, talker="x", talker_display="x", start=None, end=None)
    assert rendered.count("## 2026-04-15") == 1
    assert rendered.count("## 2026-04-16") == 1
