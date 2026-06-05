# TypeScript 迁移设计

## 背景

`wx-digest` 当前是 Python CLI，通过 WeFlow HTTP API 拉取微信联系人、会话、消息和媒体，再调用 voice-pipeline 完成语音转写，最后导出 Markdown。现有 Python 版行为已经由单元测试覆盖，命令入口是 `wxd`。

这次重构的目标是把项目技术栈完整迁移到 TypeScript，并把构建产物通过 `pnpm link --global` 暴露为全局 `wxd` 命令。同时，同步更新本地 Codex skill，确保后续使用和排障说明指向新的 TypeScript 工作流。

## 目标

- 用 TypeScript 重写 CLI、HTTP client、导出编排、SQLite 转写缓存和 Markdown formatter。
- 保持现有用户命令兼容：`wxd contacts`、`wxd sessions`、`wxd export`。
- 使用 `pnpm` 管理依赖、构建、测试和全局链接。
- 通过 `package.json` 的 `bin` 字段把 `dist/cli.js` 暴露为 `wxd`。
- 删除 Python 技术栈文件和源码，避免双栈长期并存。
- 更新 `/Users/youla/skills/skills/wx-digest/SKILL.md`，把 `uv run`、`pytest`、Python 模块路径替换为 `pnpm`、Vitest 和 TypeScript 模块路径。

## 非目标

- 不改变 WeFlow 和 voice-pipeline 的 HTTP 契约。
- 不实现 wcdb 直连、silk 解码或本地 ASR。
- 不新增 Markdown 以外的导出格式。
- 不改变 `fast` 转写模式的默认行为。
- 不把 `wxd` 发布到 npm registry；本次只做本机 `pnpm link --global`。

## 技术栈

- Runtime: Node.js。
- Package manager: `pnpm`。
- Language: TypeScript，使用 `tsc` 编译到 `dist/`。
- CLI: `commander`。
- HTTP: Node 内置 `fetch` 与 `FormData`，不额外引入 HTTP 客户端，除非测试或文件上传遇到 Node 兼容问题。
- Env: `dotenv`。
- SQLite: `better-sqlite3`。
- Testing: `vitest`。
- Type checking: `tsc --noEmit` 或 `pnpm build`。

## 全局命令设计

`package.json` 配置：

```json
{
  "type": "module",
  "bin": {
    "wxd": "./dist/cli.js"
  },
  "scripts": {
    "build": "tsc",
    "test": "vitest run",
    "link:global": "pnpm build && pnpm link --global"
  }
}
```

`src/cli.ts` 编译后必须保留 shebang：

```ts
#!/usr/bin/env node
```

验收命令：

```sh
pnpm install
pnpm test
pnpm build
pnpm link --global
wxd --help
```

## 模块设计

目标文件结构：

```text
src/
  cli.ts
  config.ts
  types.ts
  weflow.ts
  vp.ts
  cache.ts
  transcribe.ts
  pipeline.ts
  formatters/
    markdown.ts
tests/
  cli-smoke.test.ts
  markdown-formatter.test.ts
  cache.test.ts
  vp-client.test.ts
  weflow-client.test.ts
```

各模块职责：

- `src/cli.ts`: 定义 `contacts`、`sessions`、`export` 命令，负责参数解析、表格输出和导出完成摘要。
- `src/config.ts`: 读取 `.env` 和环境变量，产出 `Settings`。
- `src/types.ts`: 定义 `Contact`、`Session`、`Message`、`ExportResult` 等类型与消息类型判断函数。
- `src/weflow.ts`: 封装 WeFlow HTTP API，包含联系人、会话、群成员、分页消息和媒体下载。
- `src/vp.ts`: 封装 voice-pipeline 任务提交、轮询、artifact 获取和错误处理。
- `src/cache.ts`: 用 SQLite 存储 `(local_id, wav_sha256) -> transcript`。
- `src/transcribe.ts`: 下载语音 wav、计算 sha256、查缓存、提交 voice-pipeline、写回缓存。
- `src/pipeline.ts`: 编排会话导出流程，包含会话名解析、群成员映射、图片下载、语音转写和 Markdown 写入。
- `src/formatters/markdown.ts`: 渲染 Markdown，保持现有排序、图片引用、语音占位和 speaker 标签清理行为。

## 行为兼容

以下命令保持兼容：

```sh
wxd contacts --keyword 张
wxd sessions --keyword 群
wxd export wxid_xxx --out ~/Desktop/chat.md
wxd export xxx@chatroom --start 20260401 --end 20260420 --transcribe --out ~/Desktop/group.md
```

环境变量保持兼容：

```sh
WEFLOW_BASE_URL=http://127.0.0.1:5031
WEFLOW_TOKEN=
VP_BASE_URL=http://127.0.0.1:8000
VP_DEFAULT_MODE=fast
CACHE_DIR=~/.cache/wx-digest
```

导出产物保持兼容：

- Markdown 标题仍为 `# 微信会话：<显示名> (<talker>)`。
- 消息按 `createTime`、`localId` 升序。
- 图片下载到 `<out basename>.assets/` 并使用相对 Markdown 图片路径引用。
- 未转写语音显示 `🎤 [语音消息 - 未转写]`。
- 转写文本清理 `[00:00] SPEAKER_00:` 这类标签并合并多行。

## 测试策略

迁移时先把 Python 测试行为翻译成 Vitest，再写实现。

测试覆盖：

- CLI smoke: `--help` 展示三个子命令，`export --help` 展示 `--out`、`--start`、`--end`、`--transcribe`。
- Markdown formatter: 基本对话、未转写语音、speaker 标签清理、图片消息、时间排序和跨日期分段。
- WeFlow client: token 必填、联系人字段解析、消息分页、默认请求图片媒体、HTTP 错误抛出。
- voice-pipeline client: content type 推断、提交任务、同步 completed 短路、轮询完成、失败抛错、获取 transcript。
- Transcript cache: sha256 计算、SQLite set/get/replace。

验收标准：

```sh
pnpm test
pnpm build
pnpm link --global
wxd --help
```

## 迁移步骤

1. 添加 TS 项目配置：`package.json`、`tsconfig.json`、Vitest 配置和 `pnpm-lock.yaml`。
2. 按测试先行迁移 formatter、types、cache、HTTP clients。
3. 迁移 transcribe、pipeline 和 CLI。
4. 更新 README、开发命令和文档中 Python 相关说明。
5. 删除 Python 源码、Python 测试、`pyproject.toml` 和 `uv.lock`。
6. 更新 wx-digest skill，把日常命令、测试命令、模块路径同步到 TS 版。
7. 跑完整验收命令并提交最终迁移。

## 风险与处理

- `better-sqlite3` 有 native dependency。处理方式：使用 `pnpm install` 编译本机依赖；如果安装失败，再评估 `sqlite3` 或纯 JS SQLite 替代，但默认不提前复杂化。
- Node `fetch` 上传文件的 multipart 兼容性需要测试确认。处理方式：Vitest 中覆盖 `/api/jobs` 请求形状；若 Node 内置 `FormData` 不够顺手，再引入 `undici` 或 `formdata-node`。
- `pnpm link --global` 依赖 pnpm 全局 bin 配置。处理方式：在 README 和 skill 中写清 `pnpm link --global`，如失败让用户先运行 `pnpm setup` 并重开 shell。
- 完整语言迁移可能引入行为偏差。处理方式：先迁移现有测试语义，所有核心行为以测试和文档契约验收。

## 交付结果

- 仓库只保留 TypeScript 实现。
- `pnpm test` 和 `pnpm build` 通过。
- `pnpm link --global` 后可直接运行 `wxd --help`。
- `/Users/youla/skills/skills/wx-digest/SKILL.md` 指向新的 TypeScript 工作流。
