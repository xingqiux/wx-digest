"""typer CLI 入口。"""

from __future__ import annotations

from pathlib import Path

import typer
from rich.console import Console
from rich.table import Table

from wxd.config import load_settings
from wxd.pipeline import export_session
from wxd.weflow import WeFlowClient


app = typer.Typer(help="wx-digest: 微信会话导出 CLI")
console = Console()


@app.command()
def contacts(keyword: str | None = typer.Option(None, help="过滤 username/displayName/remark")) -> None:
    """列出微信联系人。"""

    settings = load_settings()
    with WeFlowClient(settings.weflow_base_url, settings.weflow_token) as client:
        items = client.list_contacts(keyword=keyword)

    table = Table(show_lines=False)
    table.add_column("username")
    table.add_column("display_name")
    table.add_column("remark")
    for c in items:
        table.add_row(c.username, c.display_name, c.remark)
    console.print(table)
    console.print(f"[dim]共 {len(items)} 条[/dim]")


@app.command()
def sessions(keyword: str | None = typer.Option(None, help="过滤 username/displayName")) -> None:
    """列出最近会话。"""

    settings = load_settings()
    with WeFlowClient(settings.weflow_base_url, settings.weflow_token) as client:
        items = client.list_sessions(keyword=keyword)

    table = Table(show_lines=False)
    table.add_column("username")
    table.add_column("display_name")
    table.add_column("type")
    table.add_column("last_ts")
    for s in items:
        table.add_row(s.username, s.display_name, str(s.type), str(s.last_timestamp))
    console.print(table)
    console.print(f"[dim]共 {len(items)} 条[/dim]")


@app.command()
def export(
    talker: str = typer.Argument(..., help="会话 ID（私聊 wxid 或 xxx@chatroom）"),
    out: Path = typer.Option(..., "--out", help="输出 Markdown 路径"),
    start: str | None = typer.Option(None, help="起始时间，YYYYMMDD 或时间戳"),
    end: str | None = typer.Option(None, help="结束时间，YYYYMMDD 或时间戳"),
    transcribe: bool = typer.Option(False, "--transcribe/--no-transcribe", help="是否转写语音"),
) -> None:
    """导出指定会话为 Markdown。"""

    settings = load_settings()

    def progress(index: int, total: int, local_id: int) -> None:
        console.print(f"[dim]转写 {index}/{total} (msg {local_id})[/dim]")

    result = export_session(
        settings,
        talker=talker,
        out_path=out,
        start=start,
        end=end,
        transcribe=transcribe,
        progress_cb=progress if transcribe else None,
    )
    console.print(
        f"[green]导出完成:[/green] {result.out_path}\n"
        f"消息 {result.total_messages} 条，语音 {result.voice_messages} 条，"
        f"图片 {result.image_messages} 条，"
        f"转写 {result.transcribed} 条"
    )


def main() -> None:
    app()
