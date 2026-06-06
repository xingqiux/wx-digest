import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, test, vi } from "vitest";

import { guessAudioContentType, VoicePipelineClient, VPError } from "../src/vp.js";

const BASE = "http://test-vp";

let tempDirs: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  tempDirs = [];
});

async function tempFile(name: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "wxd-vp-test-"));
  tempDirs.push(dir);
  const file = join(dir, name);
  await writeFile(file, Buffer.from("RIFF....fakewav...."));
  return file;
}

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

describe("VoicePipelineClient", () => {
  test("guesses audio content types", () => {
    expect(guessAudioContentType("a.wav")).toBe("audio/wav");
    expect(guessAudioContentType("a.m4a")).toBe("audio/mp4");
    expect(guessAudioContentType("a.mp3")).toBe("audio/mpeg");
    expect(guessAudioContentType("a.bin")).toBe("application/octet-stream");
  });

  test("submits audio", async () => {
    const wav = await tempFile("voice_1.wav");
    mockFetch((url, init) => {
      expect(url.pathname).toBe("/api/jobs");
      expect(init?.method).toBe("POST");
      expect(init?.body).toBeInstanceOf(FormData);
      return jsonResponse(
        {
          job_id: "job-123",
          recording_id: "20260420_wx_voice_1",
          status: "pending",
          status_url: "/api/jobs/job-123",
          events_url: "/api/jobs/job-123/events",
        },
        { status: 201 },
      );
    });

    const client = new VoicePipelineClient(BASE);
    const result = await client.submitAudio(wav, { topic: "wx_voice_1" });

    expect(result.jobId).toBe("job-123");
    expect(result.recordingId).toContain("wx_voice_1");
  });

  test("short-circuits synchronous completion", async () => {
    const wav = await tempFile("voice_1.wav");
    const calls: string[] = [];
    mockFetch((url) => {
      calls.push(url.pathname);
      return jsonResponse(
        {
          job_id: "job-123",
          recording_id: "20260420_wx_voice_1",
          status: "completed",
          status_url: "/api/jobs/job-123",
          events_url: "/api/jobs/job-123/events",
        },
        { status: 201 },
      );
    });

    const client = new VoicePipelineClient(BASE);
    const { jobId } = await client.submitAudio(wav, { topic: "wx_voice_1" });
    const result = await client.waitForCompletion(jobId, { pollIntervalMs: 0 });

    expect(result.status).toBe("completed");
    expect(calls).toEqual(["/api/jobs"]);
  });

  test("polls until completed", async () => {
    const responses = [
      { job_id: "job-123", status: "running" },
      { job_id: "job-123", status: "completed" },
    ];
    mockFetch(() => jsonResponse(responses.shift()));

    const client = new VoicePipelineClient(BASE);
    const result = await client.waitForCompletion("job-123", { pollIntervalMs: 0 });

    expect(result.status).toBe("completed");
  });

  test("raises on failed jobs", async () => {
    mockFetch(() => jsonResponse({ job_id: "job-x", status: "failed" }));

    const client = new VoicePipelineClient(BASE);
    await expect(client.waitForCompletion("job-x", { pollIntervalMs: 0 })).rejects.toThrow(VPError);
  });

  test("fetches transcript", async () => {
    mockFetch((url) => {
      expect(url.pathname).toBe("/api/jobs/job-123/artifacts/interim/transcript_local.txt");
      return new Response("speaker_01: 你好\n");
    });

    const client = new VoicePipelineClient(BASE);
    await expect(client.fetchTranscript("job-123")).resolves.toContain("你好");
  });
});
