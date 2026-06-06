import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { isImageMessage, isVoiceMessage, type Message } from "../types.js";

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const SPEAKER_TAG_RE = /\[\d{2}:\d{2}(?::\d{2})?\]\s*SPEAKER_\d+:\s*/g;

export interface RenderOptions {
  talker: string;
  talkerDisplay: string;
  start?: string;
  end?: string;
  memberLookup?: Record<string, string>;
}

export function renderMarkdown(messages: Message[], options: RenderOptions): string {
  const memberLookup = options.memberLookup ?? {};
  const ordered = [...messages].sort((a, b) => a.createTime - b.createTime || a.localId - b.localId);
  const lines: string[] = [];
  lines.push(`# 微信会话：${options.talkerDisplay} (${options.talker})`);
  if (options.start || options.end) {
    lines.push(`> 导出区间：${options.start ?? "—"} ~ ${options.end ?? "—"}，共 ${ordered.length} 条`);
  } else {
    lines.push(`> 共 ${ordered.length} 条`);
  }
  lines.push("");

  let lastDate: string | undefined;
  for (const message of ordered) {
    const when = new Date(message.createTime * 1000);
    const dateKey = formatDate(when);
    if (dateKey !== lastDate) {
      lines.push(`## ${dateKey} ${WEEKDAYS[when.getDay()]}`);
      lines.push("");
      lastDate = dateKey;
    }

    const sender = message.isSend ? "我" : resolveSender(message, memberLookup);
    lines.push(`**${formatTime(when)}** ${sender}`);
    lines.push(formatBody(message));
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export async function writeMarkdown(messages: Message[], outPath: string, options: RenderOptions): Promise<void> {
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, renderMarkdown(messages, options), "utf8");
}

function resolveSender(message: Message, memberLookup: Record<string, string>): string {
  const sender = message.senderUsername;
  if (!sender) {
    return "对方";
  }
  return memberLookup[sender] ?? sender;
}

function formatBody(message: Message): string {
  if (isImageMessage(message)) {
    if (message.mediaMarkdownPath) {
      return `![图片](${message.mediaMarkdownPath})`;
    }
    return "[图片]";
  }
  if (isVoiceMessage(message)) {
    if (message.transcribedText) {
      return `🎤 ${cleanTranscript(message.transcribedText)}`;
    }
    return "🎤 [语音消息 - 未转写]";
  }
  const text = (message.content ?? "").trim();
  return text || "[空消息]";
}

export function cleanTranscript(text: string): string {
  const cleaned = text.replace(SPEAKER_TAG_RE, "");
  return cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ");
}

function formatDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatTime(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}
