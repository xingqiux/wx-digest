import { mkdir } from "node:fs/promises";
import { basename, dirname, extname, join, parse } from "node:path";

import { TranscriptCache } from "./cache.js";
import type { Settings } from "./config.js";
import { writeMarkdown } from "./formatters/markdown.js";
import { VoiceTranscriber } from "./transcribe.js";
import type { ExportResult, Message, Session, Contact } from "./types.js";
import { isImageMessage, isVoiceMessage } from "./types.js";
import { VoicePipelineClient } from "./vp.js";
import { WeFlowClient } from "./weflow.js";

export interface ExportSessionOptions {
  talker: string;
  outPath: string;
  start?: string;
  end?: string;
  transcribe?: boolean;
  progressCb?: (index: number, total: number, localId: number) => void;
}

export interface WeFlowLike {
  listSessions(keyword?: string, limit?: number): Promise<Session[]>;
  listContacts(keyword?: string, limit?: number): Promise<Contact[]>;
  listGroupMembers(chatroomId: string): Promise<Record<string, unknown>[]>;
  listMessages(talker: string, options?: Record<string, unknown>): Promise<Message[]>;
  downloadMedia(mediaUrl: string, dest: string): Promise<string>;
}

export interface ExportSessionDeps {
  weflow?: WeFlowLike;
  transcribeMessage?: (message: Message) => Promise<string | undefined>;
}

export async function exportSession(
  settings: Settings,
  options: ExportSessionOptions,
  deps: ExportSessionDeps = {},
): Promise<ExportResult> {
  const weflow = deps.weflow ?? new WeFlowClient(settings.weflowBaseUrl, settings.weflowToken);
  const talkerDisplay = await resolveTalkerDisplay(weflow, options.talker);
  const memberLookup = await buildMemberLookup(weflow, options.talker);
  const messages = await weflow.listMessages(options.talker, {
    start: options.start,
    end: options.end,
    includeVoice: options.transcribe ?? false,
    includeImage: true,
  });

  const voiceMessages = messages.filter(isVoiceMessage);
  const imageMessages = messages.filter(isImageMessage);
  await downloadImages(weflow, imageMessages, options.outPath);

  let transcribed = 0;
  if (options.transcribe && voiceMessages.length > 0) {
    if (deps.transcribeMessage) {
      for (const [index, message] of voiceMessages.entries()) {
        options.progressCb?.(index + 1, voiceMessages.length, message.localId);
        const text = await deps.transcribeMessage(message);
        if (text) {
          message.transcribedText = text;
          transcribed += 1;
        }
      }
    } else {
      const cache = new TranscriptCache(settings.cacheDir);
      try {
        const vp = new VoicePipelineClient(settings.vpBaseUrl);
        const transcriber = new VoiceTranscriber(weflow, vp, cache);
        for (const [index, message] of voiceMessages.entries()) {
          options.progressCb?.(index + 1, voiceMessages.length, message.localId);
          const text = await transcriber.transcribe(message);
          if (text) {
            message.transcribedText = text;
            transcribed += 1;
          }
        }
      } finally {
        cache.close();
      }
    }
  }

  await writeMarkdown(messages, options.outPath, {
    talker: options.talker,
    talkerDisplay,
    start: options.start,
    end: options.end,
    memberLookup,
  });

  return {
    outPath: options.outPath,
    totalMessages: messages.length,
    voiceMessages: voiceMessages.length,
    imageMessages: imageMessages.length,
    transcribed,
  };
}

async function downloadImages(weflow: Pick<WeFlowLike, "downloadMedia">, imageMessages: Message[], outPath: string): Promise<void> {
  const assetsName = `${parse(outPath).name}.assets`;
  const assetsDir = join(dirname(outPath), assetsName);
  await mkdir(assetsDir, { recursive: true });
  for (const message of imageMessages) {
    if (!message.mediaUrl) {
      continue;
    }
    const filename = `image_${message.localId}${imageSuffix(message)}`;
    const dest = join(assetsDir, filename);
    await weflow.downloadMedia(message.mediaUrl, dest);
    message.mediaMarkdownPath = `${assetsName}/${filename}`;
  }
}

function imageSuffix(message: Message): string {
  const filename = message.mediaFileName ?? basename(new URL(message.mediaUrl ?? "http://x/image.jpg").pathname);
  const suffix = extname(filename).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".gif", ".webp"].includes(suffix)) {
    return suffix;
  }
  return ".jpg";
}

async function resolveTalkerDisplay(weflow: Pick<WeFlowLike, "listSessions" | "listContacts">, talker: string): Promise<string> {
  const sessions = await weflow.listSessions();
  const session = sessions.find((item) => item.username === talker);
  if (session) {
    return session.displayName || talker;
  }
  const contacts = await weflow.listContacts();
  const contact = contacts.find((item) => item.username === talker);
  if (contact) {
    return contact.displayName || contact.remark || contact.nickname || talker;
  }
  return talker;
}

async function buildMemberLookup(weflow: Pick<WeFlowLike, "listGroupMembers">, talker: string): Promise<Record<string, string>> {
  if (!talker.endsWith("@chatroom")) {
    return {};
  }
  const members = await weflow.listGroupMembers(talker);
  const lookup: Record<string, string> = {};
  for (const member of members) {
    const wxid = member.wxid;
    if (typeof wxid !== "string") {
      continue;
    }
    const name = firstString(member.groupNickname, member.remark, member.displayName, member.nickname) ?? wxid;
    lookup[wxid] = name;
  }
  return lookup;
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.length > 0) {
      return value;
    }
  }
  return undefined;
}
