import { describe, expect, test } from "vitest";

import { renderMarkdown } from "../src/formatters/markdown.js";
import type { Message } from "../src/types.js";

function ts(year: number, month: number, day: number, hour = 10, minute = 0): number {
  return Math.floor(new Date(year, month - 1, day, hour, minute).getTime() / 1000);
}

describe("Markdown formatter", () => {
  test("renders basic dialogue without blockquotes on message bodies", () => {
    const messages: Message[] = [
      {
        localId: 1,
        localType: 1,
        createTime: ts(2026, 4, 15, 10, 32),
        isSend: 0,
        senderUsername: "wxid_a",
        content: "你好",
      },
      {
        localId: 2,
        localType: 34,
        createTime: ts(2026, 4, 15, 10, 33),
        isSend: 0,
        senderUsername: "wxid_a",
        mediaUrl: "http://x/voice_2.wav",
        transcribedText: "明天下午三点开会",
      },
      {
        localId: 3,
        localType: 1,
        createTime: ts(2026, 4, 15, 10, 35),
        isSend: 1,
        content: "收到",
      },
    ];

    const rendered = renderMarkdown(messages, {
      talker: "wxid_a",
      talkerDisplay: "张三",
      start: "20260415",
      end: "20260415",
      memberLookup: { wxid_a: "张三" },
    });

    expect(rendered).toContain("# 微信会话：张三 (wxid_a)");
    expect(rendered).toContain("## 2026-04-15");
    expect(rendered).toContain("**10:32** 张三");
    expect(rendered).toContain("\n你好\n");
    expect(rendered).toContain("🎤 明天下午三点开会");
    expect(rendered).toContain("**10:35** 我");
    expect(rendered).not.toContain("> 你好");
  });

  test("shows placeholder for voice without transcript", () => {
    const rendered = renderMarkdown(
      [
        {
          localId: 9,
          localType: 34,
          createTime: ts(2026, 1, 1),
          isSend: 0,
          senderUsername: "wxid_b",
          mediaUrl: "http://x/voice_9.wav",
        },
      ],
      { talker: "wxid_b", talkerDisplay: "李四", start: undefined, end: undefined },
    );

    expect(rendered).toContain("[语音消息 - 未转写]");
  });

  test("strips speaker tags from transcripts", () => {
    const rendered = renderMarkdown(
      [
        {
          localId: 10,
          localType: 34,
          createTime: ts(2026, 1, 2),
          isSend: 0,
          senderUsername: "wxid_c",
          transcribedText: "[00:00] SPEAKER_00: 哎你好\n[00:05] SPEAKER_00: 我想问一下",
        },
      ],
      { talker: "wxid_c", talkerDisplay: "王五", start: undefined, end: undefined },
    );

    expect(rendered).toContain("🎤 哎你好 我想问一下");
    expect(rendered).not.toContain("SPEAKER_");
    expect(rendered).not.toContain("[00:00]");
  });

  test("renders image messages as markdown images", () => {
    const rendered = renderMarkdown(
      [
        {
          localId: 11,
          localType: 3,
          createTime: ts(2026, 1, 2),
          isSend: 1,
          content: "[图片]",
          mediaType: "image",
          mediaMarkdownPath: "out.assets/image_11.jpg",
        },
      ],
      { talker: "wxid_c", talkerDisplay: "王五", start: undefined, end: undefined },
    );

    expect(rendered).toContain("![图片](out.assets/image_11.jpg)");
  });

  test("sorts messages chronologically", () => {
    const rendered = renderMarkdown(
      [
        { localId: 3, localType: 1, createTime: ts(2026, 4, 15, 12), content: "午" },
        { localId: 1, localType: 1, createTime: ts(2026, 4, 15, 9), content: "晨" },
        { localId: 2, localType: 1, createTime: ts(2026, 4, 15, 10), content: "上" },
      ],
      { talker: "x", talkerDisplay: "x", start: undefined, end: undefined },
    );

    expect(rendered.indexOf("晨")).toBeLessThan(rendered.indexOf("上"));
    expect(rendered.indexOf("上")).toBeLessThan(rendered.indexOf("午"));
  });

  test("breaks date sections", () => {
    const rendered = renderMarkdown(
      [
        { localId: 1, localType: 1, createTime: ts(2026, 4, 15), content: "day1" },
        { localId: 2, localType: 1, createTime: ts(2026, 4, 16), content: "day2" },
      ],
      { talker: "x", talkerDisplay: "x", start: undefined, end: undefined },
    );

    expect(rendered.match(/## 2026-04-15/g)).toHaveLength(1);
    expect(rendered.match(/## 2026-04-16/g)).toHaveLength(1);
  });
});
