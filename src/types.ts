export interface Contact {
  username: string;
  displayName: string;
  remark: string;
  nickname: string;
  alias: string;
  type: string;
}

export interface Session {
  username: string;
  displayName: string;
  type: number;
  lastTimestamp: number;
  unreadCount: number;
}

export interface Message {
  localId: number;
  serverId?: string | null;
  localType: number;
  createTime: number;
  isSend?: number;
  senderUsername?: string | null;
  content?: string;
  mediaType?: string | null;
  mediaUrl?: string | null;
  mediaLocalPath?: string | null;
  mediaFileName?: string | null;
  transcribedText?: string | null;
  mediaMarkdownPath?: string | null;
}

export interface ExportResult {
  outPath: string;
  totalMessages: number;
  voiceMessages: number;
  imageMessages: number;
  transcribed: number;
}

export function isVoiceMessage(message: Message): boolean {
  return message.localType === 34;
}

export function isImageMessage(message: Message): boolean {
  return message.localType === 3 || message.mediaType === "image";
}

export function parseContact(raw: Record<string, unknown>): Contact {
  return {
    username: String(raw.username ?? ""),
    displayName: String(raw.displayName ?? ""),
    remark: String(raw.remark ?? ""),
    nickname: String(raw.nickname ?? ""),
    alias: String(raw.alias ?? ""),
    type: String(raw.type ?? "friend"),
  };
}

export function parseSession(raw: Record<string, unknown>): Session {
  return {
    username: String(raw.username ?? ""),
    displayName: String(raw.displayName ?? ""),
    type: Number(raw.type ?? 1),
    lastTimestamp: Number(raw.lastTimestamp ?? 0),
    unreadCount: Number(raw.unreadCount ?? 0),
  };
}

export function parseMessage(raw: Record<string, unknown>): Message {
  const rawServerId = raw.serverId;
  const serverId = rawServerId === undefined || rawServerId === null || rawServerId === "" ? null : String(rawServerId);
  return {
    localId: Number(raw.localId),
    serverId,
    localType: Number(raw.localType),
    createTime: Number(raw.createTime),
    isSend: Number(raw.isSend ?? 0),
    senderUsername: raw.senderUsername === undefined || raw.senderUsername === null ? null : String(raw.senderUsername),
    content: String(raw.content ?? ""),
    mediaType: raw.mediaType === undefined || raw.mediaType === null ? null : String(raw.mediaType),
    mediaUrl: raw.mediaUrl === undefined || raw.mediaUrl === null ? null : String(raw.mediaUrl),
    mediaLocalPath: raw.mediaLocalPath === undefined || raw.mediaLocalPath === null ? null : String(raw.mediaLocalPath),
    mediaFileName: raw.mediaFileName === undefined || raw.mediaFileName === null ? null : String(raw.mediaFileName),
  };
}
