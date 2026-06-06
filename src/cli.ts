#!/usr/bin/env node

import { Command } from "commander";

import { loadSettings, type Settings } from "./config.js";
import { exportSession, type WeFlowLike, type ExportSessionOptions } from "./pipeline.js";
import type { ExportResult } from "./types.js";
import { WeFlowClient } from "./weflow.js";

export interface CliDeps {
  loadSettings: () => Settings;
  createWeFlowClient: (settings: Settings) => WeFlowLike;
  exportSession: (settings: Settings, options: ExportSessionOptions) => Promise<ExportResult>;
  write: (text: string) => void;
}

const defaultDeps: CliDeps = {
  loadSettings,
  createWeFlowClient: (settings) => new WeFlowClient(settings.weflowBaseUrl, settings.weflowToken),
  exportSession,
  write: (text) => {
    process.stdout.write(text);
  },
};

export function createProgram(overrides: Partial<CliDeps> = {}): Command {
  const deps = { ...defaultDeps, ...overrides };
  const program = new Command();
  program
    .name("wxd")
    .description("wx-digest: 微信会话导出 CLI")
    .showHelpAfterError();

  program
    .command("contacts")
    .description("列出微信联系人")
    .option("--keyword <keyword>", "过滤 username/displayName/remark")
    .action(async (options: { keyword?: string }) => {
      const settings = deps.loadSettings();
      const client = deps.createWeFlowClient(settings);
      const contacts = await client.listContacts(options.keyword);
      for (const contact of contacts) {
        deps.write(`${contact.username}\t${contact.displayName}\t${contact.remark}\n`);
      }
      deps.write(`共 ${contacts.length} 条\n`);
    });

  program
    .command("sessions")
    .description("列出最近会话")
    .option("--keyword <keyword>", "过滤 username/displayName")
    .action(async (options: { keyword?: string }) => {
      const settings = deps.loadSettings();
      const client = deps.createWeFlowClient(settings);
      const sessions = await client.listSessions(options.keyword);
      for (const session of sessions) {
        deps.write(`${session.username}\t${session.displayName}\t${session.type}\t${session.lastTimestamp}\n`);
      }
      deps.write(`共 ${sessions.length} 条\n`);
    });

  program
    .command("export")
    .description("导出指定会话为 Markdown")
    .argument("<talker>", "会话 ID（私聊 wxid 或 xxx@chatroom）")
    .requiredOption("--out <path>", "输出 Markdown 路径")
    .option("--start <time>", "起始时间，YYYYMMDD 或时间戳")
    .option("--end <time>", "结束时间，YYYYMMDD 或时间戳")
    .option("--transcribe", "是否转写语音", false)
    .action(async (talker: string, options: { out: string; start?: string; end?: string; transcribe?: boolean }) => {
      const settings = deps.loadSettings();
      const result = await deps.exportSession(settings, {
        talker,
        outPath: options.out,
        start: options.start,
        end: options.end,
        transcribe: options.transcribe ?? false,
        progressCb: options.transcribe
          ? (index, total, localId) => deps.write(`转写 ${index}/${total} (msg ${localId})\n`)
          : undefined,
      });
      deps.write(
        `导出完成: ${result.outPath}\n` +
          `消息 ${result.totalMessages} 条，语音 ${result.voiceMessages} 条，图片 ${result.imageMessages} 条，转写 ${result.transcribed} 条\n`,
      );
    });

  return program;
}

export async function main(argv = process.argv): Promise<void> {
  const program = createProgram();
  await program.parseAsync(argv);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
