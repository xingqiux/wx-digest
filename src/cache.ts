import { createHash } from "node:crypto";
import { createReadStream, mkdirSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import Database from "better-sqlite3";

export async function sha256File(path: string): Promise<string> {
  const digest = createHash("sha256");
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(path);
    stream.on("data", (chunk) => digest.update(chunk));
    stream.on("error", reject);
    stream.on("end", resolve);
  });
  return digest.digest("hex");
}

export class TranscriptCache {
  private readonly db: Database.Database;

  constructor(cacheDir: string) {
    mkdirSync(cacheDir, { recursive: true });
    this.db = new Database(join(cacheDir, "transcripts.db"));
    this.db
      .prepare(
        `
        CREATE TABLE IF NOT EXISTS transcripts (
          local_id INTEGER NOT NULL,
          wav_sha  TEXT NOT NULL,
          text     TEXT NOT NULL,
          PRIMARY KEY (local_id, wav_sha)
        )
      `,
      )
      .run();
  }

  get(localId: number, wavSha: string): string | undefined {
    const row = this.db
      .prepare("SELECT text FROM transcripts WHERE local_id = ? AND wav_sha = ?")
      .get(localId, wavSha) as { text: string } | undefined;
    return row?.text;
  }

  set(localId: number, wavSha: string, text: string): void {
    this.db
      .prepare("INSERT OR REPLACE INTO transcripts (local_id, wav_sha, text) VALUES (?, ?, ?)")
      .run(localId, wavSha, text);
  }

  close(): void {
    this.db.close();
  }
}

export async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}
