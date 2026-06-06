import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";

export const TERMINAL_STATUSES = new Set(["completed", "failed", "partial"]);

export class VPError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VPError";
  }
}

export interface SubmitAudioOptions {
  topic: string;
  mode?: string;
}

export interface SubmitAudioResult {
  jobId: string;
  recordingId: string;
}

export interface WaitOptions {
  pollIntervalMs?: number;
  timeoutMs?: number;
}

export class VoicePipelineClient {
  private readonly baseUrl: string;
  private readonly completedJobs = new Set<string>();

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  async submitAudio(wavPath: string, options: SubmitAudioOptions): Promise<SubmitAudioResult> {
    const form = new FormData();
    const bytes = await readFile(wavPath);
    const file = new File([bytes], basename(wavPath), { type: guessAudioContentType(wavPath) });
    form.set("file", file);
    form.set("topic", options.topic);
    form.set("mode", options.mode ?? "fast");
    form.set("priority", "normal");

    const payload = await this.parseJson(
      await fetch(`${this.baseUrl}/api/jobs`, {
        method: "POST",
        body: form,
      }),
    );
    if (payload.status === "completed") {
      this.completedJobs.add(String(payload.job_id));
    }
    return { jobId: String(payload.job_id), recordingId: String(payload.recording_id) };
  }

  async waitForCompletion(jobId: string, options: WaitOptions = {}): Promise<Record<string, unknown>> {
    if (this.completedJobs.has(jobId)) {
      return { job_id: jobId, status: "completed" };
    }
    const pollIntervalMs = options.pollIntervalMs ?? 1000;
    const timeoutMs = options.timeoutMs ?? 600_000;
    const deadline = Date.now() + timeoutMs;

    while (true) {
      const payload = await this.parseJson(await fetch(`${this.baseUrl}/api/jobs/${jobId}`));
      const status = String(payload.status ?? "unknown");
      if (TERMINAL_STATUSES.has(status)) {
        if (status !== "completed") {
          throw new VPError(`voice-pipeline job ${jobId} ended with status=${status}`);
        }
        return payload;
      }
      if (Date.now() > deadline) {
        throw new VPError(`voice-pipeline job ${jobId} timed out (last status=${status})`);
      }
      await sleep(pollIntervalMs);
    }
  }

  async fetchTranscript(jobId: string, artifact = "interim/transcript_local.txt"): Promise<string> {
    const response = await fetch(`${this.baseUrl}/api/jobs/${jobId}/artifacts/${artifact}`);
    if (response.status === 404) {
      throw new VPError(`voice-pipeline artifact not found: ${artifact}`);
    }
    if (!response.ok) {
      throw new VPError(`voice-pipeline GET artifact HTTP ${response.status}`);
    }
    return response.text();
  }

  private async parseJson(response: Response): Promise<Record<string, unknown>> {
    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      throw new VPError(`voice-pipeline returned non-JSON (${response.status})`);
    }
    if (!isRecord(payload)) {
      throw new VPError(`voice-pipeline returned non-object payload: ${String(payload)}`);
    }
    if (response.ok) {
      return payload;
    }
    throw new VPError(String(payload.message ?? `voice-pipeline HTTP ${response.status}`));
  }
}

export function guessAudioContentType(path: string): string {
  switch (extname(path).toLowerCase()) {
    case ".wav":
      return "audio/wav";
    case ".m4a":
    case ".mp4":
      return "audio/mp4";
    case ".mp3":
      return "audio/mpeg";
    case ".flac":
      return "audio/flac";
    default:
      return "application/octet-stream";
  }
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
