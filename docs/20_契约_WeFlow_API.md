# 依赖：WeFlow HTTP API（端口 5031）

> 来源：`/Users/youla/github/WeFlow/electron/services/httpService.ts` + `docs/HTTP-API.md`

认证：所有请求带 `Authorization: Bearer <access_token>`，token 在 WeFlow 设置页生成。

## 用到的接口

### `GET /api/v1/sessions?keyword=&limit=50`

返回 `{success, count, sessions: [{username, displayName, type, lastTimestamp, ...}]}`。

### `GET /api/v1/contacts?keyword=&limit=200`

返回 `{success, count, contacts: [{username, displayName, remark, nickname, alias, type}]}`。

### `GET /api/v1/group-members?chatroomId=`

返回 `{success, count, members: [{wxid, groupNickname, remark, nickname, ...}]}`。
仅在导出群聊时拉一次，用于把 `senderUsername` 翻译成显示名。

### `GET /api/v1/messages`

参数：

| 参数 | 类型 | 说明 |
|---|---|---|
| `talker` | string | 必填，wxid 或 chatroom |
| `start` | `YYYYMMDD` 或时间戳 | 可选 |
| `end`   | `YYYYMMDD` 或时间戳 | 可选 |
| `limit` | int | 默认 1000 |
| `offset`| int | 分页偏移 |
| `media` | `0/1` | `=1` 时附带媒体路径 |
| `voice` | `0/1` | `=1` 时**先把 silk 解码成 wav** 落到 `~/Documents/WeFlow/api-media/{talker}/voices/voice_{localId}.wav`，再返回 `mediaUrl` 指向该文件 |

返回 `{success, talker, count, hasMore, messages: [...]}`，分页通过 `offset += count` 直到 `hasMore == false`。

**关键点**：silk → wav 完全在 WeFlow 端完成（`httpService.ts:1270-1288`，走 `chatService.getVoiceData()` → base64 wav → 落盘）。wx-digest 拿到的就是可直接喂 ASR 的 wav。

### `GET /api/v1/media/{relativePath}`

直接 GET `mediaUrl` 即可，二进制流。
