import { homedir } from "node:os";
import { resolve } from "node:path";

import { config as loadDotenv } from "dotenv";

export interface Settings {
  weflowBaseUrl: string;
  weflowToken: string;
  vpBaseUrl: string;
  vpDefaultMode: string;
  cacheDir: string;
}

export function loadSettings(env: NodeJS.ProcessEnv = process.env): Settings {
  if (env === process.env) {
    loadDotenv();
  }
  return {
    weflowBaseUrl: stripTrailingSlash(env.WEFLOW_BASE_URL ?? "http://127.0.0.1:5031"),
    weflowToken: env.WEFLOW_TOKEN ?? "",
    vpBaseUrl: stripTrailingSlash(env.VP_BASE_URL ?? "http://127.0.0.1:8000"),
    vpDefaultMode: env.VP_DEFAULT_MODE ?? "fast",
    cacheDir: expandHome(env.CACHE_DIR ?? "~/.cache/wx-digest"),
  };
}

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

function expandHome(path: string): string {
  if (path === "~") {
    return homedir();
  }
  if (path.startsWith("~/")) {
    return resolve(homedir(), path.slice(2));
  }
  return resolve(path);
}
