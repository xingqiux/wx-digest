import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { afterEach, describe, expect, test } from "vitest";

import { exportSession } from "../src/pipeline.js";
import type { Message } from "../src/types.js";

let tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  tempDirs = [];
});

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "wxd-pipeline-test-"));
  tempDirs.push(dir);
  return dir;
}

describe("exportSession", () => {
  test("downloads images, resolves display names, transcribes voices, and writes markdown", async () => {
    const dir = await tempDir();
    const outPath = join(dir, "chat.md");
    const messages: Message[] = [
      {
        localId: 1,
        localType: 1,
        createTime: 1776201120,
        isSend: 0,
        senderUsername: "wxid_a",
        content: "你好",
      },
      {
        localId: 2,
        localType: 3,
        createTime: 1776201180,
        isSend: 1,
        mediaType: "image",
        mediaUrl: "http://wf/media/image_2.png",
        mediaFileName: "image_2.png",
      },
      {
        localId: 3,
        localType: 34,
        createTime: 1776201240,
        isSend: 0,
        senderUsername: "wxid_a",
        mediaUrl: "http://wf/media/voice_3.wav",
      },
    ];

    const result = await exportSession(
      {
        weflowBaseUrl: "http://wf",
        weflowToken: "tk",
        vpBaseUrl: "http://vp",
        vpDefaultMode: "fast",
        cacheDir: join(dir, "cache"),
      },
      {
        talker: "wxid_a",
        outPath,
        start: "20260415",
        end: "20260415",
        transcribe: true,
      },
      {
        weflow: {
          listSessions: async () => [{ username: "wxid_a", displayName: "张三", type: 1, lastTimestamp: 0, unreadCount: 0 }],
          listContacts: async () => [],
          listGroupMembers: async () => [],
          listMessages: async () => messages,
          downloadMedia: async (_url, dest) => {
            await import("node:fs/promises").then((fs) => fs.writeFile(dest, Buffer.from(basename(dest))));
            return dest;
          },
        },
        transcribeMessage: async (message) => `转写 ${message.localId}`,
      },
    );

    expect(result.totalMessages).toBe(3);
    expect(result.imageMessages).toBe(1);
    expect(result.voiceMessages).toBe(1);
    expect(result.transcribed).toBe(1);
    await expect(readFile(outPath, "utf8")).resolves.toContain("# 微信会话：张三 (wxid_a)");
    await expect(readFile(outPath, "utf8")).resolves.toContain("![图片](chat.assets/image_2.png)");
    await expect(readFile(join(dir, "chat.assets", "image_2.png"), "utf8")).resolves.toBe("image_2.png");
    await expect(readFile(outPath, "utf8")).resolves.toContain("🎤 转写 3");
  });
});
