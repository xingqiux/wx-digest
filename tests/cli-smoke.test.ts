import { describe, expect, test } from "vitest";

import { createProgram } from "../src/cli.js";

function captureHelp(args: string[]): string {
  const program = createProgram();
  program.exitOverride();
  program.configureOutput({
    writeOut: () => undefined,
    writeErr: () => undefined,
    outputError: () => undefined,
  });
  try {
    program.parse(args, { from: "user" });
  } catch (error) {
    const commandError = error as { code?: string };
    if (commandError.code !== "commander.helpDisplayed") {
      throw error;
    }
  }
  return program.helpInformation();
}

describe("CLI smoke", () => {
  test("root help lists subcommands", () => {
    const help = captureHelp(["--help"]);

    expect(help).toContain("contacts");
    expect(help).toContain("sessions");
    expect(help).toContain("export");
  });

  test("export help shows options", () => {
    const program = createProgram();
    const exportCommand = program.commands.find((command) => command.name() === "export");

    expect(exportCommand).toBeDefined();
    const help = exportCommand!.helpInformation();
    expect(help).toContain("--out");
    expect(help).toContain("--transcribe");
    expect(help).toContain("--start");
    expect(help).toContain("--end");
  });

  test("contacts command prints rows from injected client", async () => {
    let output = "";
    const program = createProgram({
      loadSettings: () => ({
        weflowBaseUrl: "http://wf",
        weflowToken: "tk",
        vpBaseUrl: "http://vp",
        vpDefaultMode: "fast",
        cacheDir: "/tmp/cache",
      }),
      createWeFlowClient: () => ({
        listContacts: async () => [
          {
            username: "wxid_a",
            displayName: "张三",
            remark: "客户",
            nickname: "",
            alias: "",
            type: "friend",
          },
        ],
        listSessions: async () => [],
        listGroupMembers: async () => [],
        listMessages: async () => [],
        downloadMedia: async (_url, dest) => dest,
      }),
      exportSession: async () => ({ outPath: "x.md", totalMessages: 0, voiceMessages: 0, imageMessages: 0, transcribed: 0 }),
      write: (text) => {
        output += text;
      },
    });

    await program.parseAsync(["contacts"], { from: "user" });

    expect(output).toContain("wxid_a");
    expect(output).toContain("张三");
    expect(output).toContain("共 1 条");
  });

  test("export command prints summary from injected pipeline", async () => {
    let output = "";
    const program = createProgram({
      loadSettings: () => ({
        weflowBaseUrl: "http://wf",
        weflowToken: "tk",
        vpBaseUrl: "http://vp",
        vpDefaultMode: "fast",
        cacheDir: "/tmp/cache",
      }),
      createWeFlowClient: () => ({
        listContacts: async () => [],
        listSessions: async () => [],
        listGroupMembers: async () => [],
        listMessages: async () => [],
        downloadMedia: async (_url, dest) => dest,
      }),
      exportSession: async (_settings, options) => ({
        outPath: options.outPath,
        totalMessages: 3,
        voiceMessages: 1,
        imageMessages: 1,
        transcribed: 1,
      }),
      write: (text) => {
        output += text;
      },
    });

    await program.parseAsync(["export", "wxid_a", "--out", "chat.md", "--transcribe"], { from: "user" });

    expect(output).toContain("导出完成: chat.md");
    expect(output).toContain("消息 3 条，语音 1 条，图片 1 条，转写 1 条");
  });
});
