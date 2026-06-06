import { mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, test, vi } from "vitest";

import { WeFlowClient, WeFlowError } from "../src/weflow.js";

const BASE = "http://test-weflow";

let tempDirs: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  tempDirs = [];
});

function jsonResponse(payload: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(payload), {
    status: init.status ?? 200,
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
  });
}

function mockFetch(handler: (url: URL, init?: RequestInit) => Response | Promise<Response>): void {
  vi.stubGlobal("fetch", vi.fn((input: string | URL | Request, init?: RequestInit) => {
    const rawUrl = input instanceof Request ? input.url : String(input);
    return handler(new URL(rawUrl), init);
  }));
}

describe("WeFlowClient", () => {
  test("requires token", () => {
    expect(() => new WeFlowClient(BASE, "")).toThrow(WeFlowError);
  });

  test("parses contacts", async () => {
    mockFetch((url) => {
      expect(url.pathname).toBe("/api/v1/contacts");
      return jsonResponse({
        success: true,
        count: 1,
        contacts: [
          {
            username: "wxid_a",
            displayName: "张三",
            remark: "客户",
            nickname: "三哥",
            alias: "zs",
            type: "friend",
          },
        ],
      });
    });

    const client = new WeFlowClient(BASE, "tk");
    const items = await client.listContacts();

    expect(items).toHaveLength(1);
    expect(items[0].username).toBe("wxid_a");
    expect(items[0].displayName).toBe("张三");
    expect(items[0].remark).toBe("客户");
  });

  test("iterates paged messages", async () => {
    const calls: URL[] = [];
    mockFetch((url) => {
      calls.push(url);
      if (calls.length === 1) {
        return jsonResponse({
          success: true,
          talker: "wxid_a",
          count: 2,
          hasMore: true,
          messages: [
            { localId: 1, localType: 1, createTime: 100, content: "hi" },
            {
              localId: 2,
              localType: 34,
              createTime: 101,
              mediaType: "voice",
              mediaUrl: "http://test-weflow/api/v1/media/wxid_a/voices/voice_2.wav",
            },
          ],
        });
      }
      return jsonResponse({
        success: true,
        talker: "wxid_a",
        count: 1,
        hasMore: false,
        messages: [{ localId: 3, localType: 1, createTime: 102, content: "bye" }],
      });
    });

    const client = new WeFlowClient(BASE, "tk");
    const messages = await client.listMessages("wxid_a");

    expect(messages.map((message) => message.localId)).toEqual([1, 2, 3]);
    expect(messages[1].mediaUrl).toContain("voice_2.wav");
    expect(calls[1].searchParams.get("offset")).toBe("2");
  });

  test("requests image media by default", async () => {
    let requestUrl: URL | undefined;
    mockFetch((url) => {
      requestUrl = url;
      return jsonResponse({
        success: true,
        talker: "wxid_a",
        count: 1,
        hasMore: false,
        messages: [
          {
            localId: 4,
            localType: 3,
            createTime: 103,
            content: "[图片]",
            mediaType: "image",
            mediaUrl: "http://test-weflow/api/v1/media/wxid_a/images/image_4.jpg",
          },
        ],
      });
    });

    const client = new WeFlowClient(BASE, "tk");
    const messages = await client.listMessages("wxid_a", { includeVoice: false });

    expect(requestUrl?.searchParams.get("media")).toBe("1");
    expect(requestUrl?.searchParams.get("image")).toBe("1");
    expect(requestUrl?.searchParams.get("voice")).toBe("0");
    expect(messages[0].localType).toBe(3);
  });

  test("raises on HTTP error", async () => {
    mockFetch(() => new Response("unauthorized", { status: 401 }));

    const client = new WeFlowClient(BASE, "tk");
    await expect(client.listSessions()).rejects.toThrow(WeFlowError);
  });

  test("downloads media", async () => {
    const dir = await mkdtempTracked();
    const dest = join(dir, "voice.wav");
    mockFetch(() => new Response(Buffer.from("RIFF")));

    const client = new WeFlowClient(BASE, "tk");
    await client.downloadMedia("http://test-weflow/api/v1/media/voice.wav", dest);

    await expect(readFile(dest, "utf8")).resolves.toBe("RIFF");
  });
});

async function mkdtempTracked(): Promise<string> {
  const dir = join(tmpdir(), `wxd-weflow-test-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  await mkdir(dir, { recursive: true });
  tempDirs.push(dir);
  return dir;
}
