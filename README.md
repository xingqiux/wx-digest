# wx-digest

把微信会话导出成带语音转文字的 Markdown。**只做编排**：通过 HTTP 调现有的 WeFlow（解密、silk→wav）与 voice-pipeline（ASR）两个服务。

## 架构

```
wx-digest  ──HTTP──►  WeFlow        :5031   解密 + silk→wav
           ──HTTP──►  voice-pipeline :8000   ASR + 对齐
```

## 前置

1. **WeFlow** 桌面端运行，设置里开启 "API 服务" 并复制 Access Token
2. **voice-pipeline** 起服务（在 `~/proj/voice-pipeline/`）：
   ```sh
   redis-server &                                                   # 需要一次
   celery -A vp.worker.celery_app worker -Q pipeline --loglevel=info &
   uvicorn vp.service.app:app --port 8000 &
   ```
3. 配 `.env`：
   ```sh
   cp .env.example .env
   # 填入 WEFLOW_TOKEN
   ```

## 安装 & 使用

```sh
uv sync

# 列联系人 / 会话
uv run wxd contacts --keyword 张
uv run wxd sessions --keyword 项目群

# 导出（语音会转文字，结果内联到 Markdown）
uv run wxd export wxid_xxx \
  --start 20260401 --end 20260420 \
  --transcribe \
  --out ~/Desktop/chat.md
```

第二次跑相同 `(local_id, wav_sha256)` 会命中 `~/.cache/wx-digest/transcripts.db` 秒出。

## 产物示例

```markdown
# 微信会话：张三 (wxid_xxx)
> 导出区间：2026-04-01 ~ 2026-04-20，共 128 条

## 2026-04-15 周三

**10:32** 张三
> 你好

**10:33** 张三
> 🎤 明天下午三点开会

**10:35** 我
> 收到
```

## 开发

```sh
uv run pytest
uv run ruff check src tests
```

## 边界（v1）

- 不做 wcdb 直连 / silk 解码（WeFlow 的事）
- 不在本项目内跑 ASR（voice-pipeline 的事）
- 只导出 Markdown；转写固定 `fast` 模式
