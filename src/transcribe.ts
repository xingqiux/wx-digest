import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { sha256File, TranscriptCache } from "./cache.js";
import type { Message } from "./types.js";
import { isVoiceMessage } from "./types.js";
import type { VoicePipelineClient } from "./vp.js";
import type { WeFlowClient } from "./weflow.js";

export const VP_TRANSCRIBE_MODE = "fast";

export class VoiceTranscriber {
  constructor(
    private readonly weflow: Pick<WeFlowClient, "downloadMedia">,
    private readonly vp: Pick<VoicePipelineClient, "submitAudio" | "waitForCompletion" | "fetchTranscript">,
    private readonly cache: TranscriptCache,
  ) {}

  async transcribe(message: Message): Promise<string | undefined> {
    if (!isVoiceMessage(message) || !message.mediaUrl) {
      return undefined;
    }

    const temp = await mkdtemp(join(tmpdir(), "wxd_voice_"));
    try {
      const wavPath = join(temp, `voice_${message.localId}.wav`);
      await this.weflow.downloadMedia(message.mediaUrl, wavPath);
      const wavSha = await sha256File(wavPath);
      const cached = this.cache.get(message.localId, wavSha);
      if (cached !== undefined) {
        return cached;
      }

      const { jobId } = await this.vp.submitAudio(wavPath, {
        topic: `wx_voice_${message.localId}`,
        mode: VP_TRANSCRIBE_MODE,
      });
      await this.vp.waitForCompletion(jobId);
      const text = (await this.vp.fetchTranscript(jobId)).trim();
      this.cache.set(message.localId, wavSha, text);
      return text;
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  }
}
