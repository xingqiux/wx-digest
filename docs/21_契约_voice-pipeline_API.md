# 依赖：voice-pipeline HTTP API（端口 8000）

> 来源：`/Users/youla/proj/voice-pipeline/src/vp/service/routes/jobs.py`

认证：v1 无需 token（`deps.py` 是 LocalUser stub）。后续若加，统一在 `VoicePipelineClient` 注入 header。

## 用到的接口

### `POST /api/jobs`（multipart/form-data）

字段：

| 字段 | 说明 |
|---|---|
| `file` | 音频文件，后缀必须是 `.wav / .m4a / .mp3 / .flac`（见 `routes/jobs.py:48`） |
| `topic` | 主题前缀，会拼到 `recording_id`（如 `wx_voice_{localId}`） |
| `mode` | `fast`（仅 ASR）/ `normal` / `polished`；wx-digest 固定 `fast` |

返回 `{job_id, recording_id, status, status_url, events_url}`，HTTP 201。

### `GET /api/jobs/{job_id}`

返回 `{job_id, status, artifacts, ...}`，`status ∈ {pending, running, completed, failed, partial}`。

wx-digest 简单轮询：`completed/partial` → 成功；`failed` → 抛 `VPError`；其它继续。

### `GET /api/jobs/{job_id}/artifacts/interim/transcript_local.txt`

纯文本 transcript。`fast` 模式下这个产物足够。

## 参考实现

`src/vp/cli/main.py:325-461` 的 `run_remote` / `wait_for_remote_job` / `parse_service_response` / `guess_audio_content_type` 已经把整套走通过，wx-digest 的 `src/vp.ts` 沿用同一套接口语义。
