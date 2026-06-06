import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { parseContact, parseMessage, parseSession, type Contact, type Message, type Session } from "./types.js";

export class WeFlowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WeFlowError";
  }
}

export interface ListMessagesOptions {
  start?: string;
  end?: string;
  includeVoice?: boolean;
  includeImage?: boolean;
  pageSize?: number;
}

export class WeFlowClient {
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(baseUrl: string, token: string) {
    if (!token) {
      throw new WeFlowError("WEFLOW_TOKEN 未配置；请在 WeFlow 设置页复制 Access Token 写入 .env");
    }
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.token = token;
  }

  async listSessions(keyword?: string, limit = 200): Promise<Session[]> {
    const payload = await this.getJson("/api/v1/sessions", { limit, keyword });
    return asArray(payload.sessions).map(parseSession);
  }

  async listContacts(keyword?: string, limit = 500): Promise<Contact[]> {
    const payload = await this.getJson("/api/v1/contacts", { limit, keyword });
    return asArray(payload.contacts).map(parseContact);
  }

  async listGroupMembers(chatroomId: string): Promise<Record<string, unknown>[]> {
    const payload = await this.getJson("/api/v1/group-members", { chatroomId });
    return asArray(payload.members);
  }

  async listMessages(talker: string, options: ListMessagesOptions = {}): Promise<Message[]> {
    const includeVoice = options.includeVoice ?? true;
    const includeImage = options.includeImage ?? true;
    const pageSize = options.pageSize ?? 1000;
    const messages: Message[] = [];
    let offset = 0;

    while (true) {
      const params: Record<string, string | number | undefined> = {
        talker,
        limit: pageSize,
        offset,
        start: options.start,
        end: options.end,
      };
      if (includeVoice || includeImage) {
        params.media = 1;
        params.voice = includeVoice ? 1 : 0;
        params.image = includeImage ? 1 : 0;
        params.video = 0;
        params.emoji = 0;
      }

      const payload = await this.getJson("/api/v1/messages", params);
      const page = asArray(payload.messages).map(parseMessage);
      messages.push(...page);
      if (!payload.hasMore || page.length === 0) {
        return messages;
      }
      offset += page.length;
    }
  }

  async downloadMedia(mediaUrl: string, dest: string): Promise<string> {
    const response = await fetch(mediaUrl, { headers: this.headers() });
    await this.raiseOnError(response);
    await mkdir(dirname(dest), { recursive: true });
    const bytes = Buffer.from(await response.arrayBuffer());
    await writeFile(dest, bytes);
    return dest;
  }

  private async getJson(path: string, params: Record<string, string | number | undefined>): Promise<Record<string, unknown>> {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
    const response = await fetch(url, { headers: this.headers() });
    await this.raiseOnError(response);
    const payload = (await response.json()) as unknown;
    if (!isRecord(payload)) {
      throw new WeFlowError(`${path} returned non-object payload`);
    }
    if (payload.success === false) {
      throw new WeFlowError(`${path} returned success=false: ${JSON.stringify(payload)}`);
    }
    return payload;
  }

  private headers(): HeadersInit {
    return { Authorization: `Bearer ${this.token}` };
  }

  private async raiseOnError(response: Response): Promise<void> {
    if (response.ok) {
      return;
    }
    const snippet = (await response.text()).slice(0, 200);
    throw new WeFlowError(`WeFlow API HTTP ${response.status}: ${snippet}`);
  }
}

function asArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value.filter(isRecord) as Record<string, unknown>[]) : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
