import { join } from "node:path";

import { describe, expect, test } from "vitest";

import { loadSettings } from "../src/config.js";

describe("config", () => {
  test("loads defaults and env overrides", () => {
    const settings = loadSettings({
      WEFLOW_BASE_URL: "http://wf/",
      WEFLOW_TOKEN: "tk",
      VP_BASE_URL: "http://vp/",
      VP_DEFAULT_MODE: "fast",
      CACHE_DIR: "~/tmp/wxd-cache",
    });

    expect(settings.weflowBaseUrl).toBe("http://wf");
    expect(settings.weflowToken).toBe("tk");
    expect(settings.vpBaseUrl).toBe("http://vp");
    expect(settings.vpDefaultMode).toBe("fast");
    expect(settings.cacheDir).toContain(join("tmp", "wxd-cache"));
  });
});
