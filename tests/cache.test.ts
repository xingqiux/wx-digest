import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, test } from "vitest";

import { sha256File, TranscriptCache } from "../src/cache.js";

let tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  tempDirs = [];
});

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "wxd-cache-test-"));
  tempDirs.push(dir);
  return dir;
}

describe("transcript cache", () => {
  test("computes sha256 for a file", async () => {
    const dir = await tempDir();
    const target = join(dir, "a.wav");
    await writeFile(target, Buffer.from("abc"));

    await expect(sha256File(target)).resolves.toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  test("stores and replaces transcript text", async () => {
    const dir = await tempDir();
    const cache = new TranscriptCache(join(dir, "cache"));
    try {
      expect(cache.get(1, "deadbeef")).toBeUndefined();
      cache.set(1, "deadbeef", "你好世界");
      expect(cache.get(1, "deadbeef")).toBe("你好世界");
      cache.set(1, "deadbeef", "更新后");
      expect(cache.get(1, "deadbeef")).toBe("更新后");
      expect(cache.get(2, "deadbeef")).toBeUndefined();
    } finally {
      cache.close();
    }
  });
});
