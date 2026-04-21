"""CLI 烟雾测试：用 typer 的 CliRunner，验证子命令注册与 --help。"""

from __future__ import annotations

from typer.testing import CliRunner

from wxd.cli import app


runner = CliRunner()


def test_help_lists_subcommands():
    result = runner.invoke(app, ["--help"])
    assert result.exit_code == 0
    assert "contacts" in result.stdout
    assert "sessions" in result.stdout
    assert "export" in result.stdout


def test_export_help_shows_options():
    result = runner.invoke(app, ["export", "--help"])
    assert result.exit_code == 0
    assert "--out" in result.stdout
    assert "--transcribe" in result.stdout
    assert "--start" in result.stdout
