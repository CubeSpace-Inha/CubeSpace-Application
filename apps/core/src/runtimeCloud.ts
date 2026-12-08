import { readFileSync } from "node:fs";
import { cloudUrl } from "./cloud";

export function runtimeCloudUrl(configPath: string | undefined, devUrl: string | undefined): string | null {
  if (!configPath) return cloudUrl(devUrl);
  try {
    const raw = readFileSync(configPath, "utf8").trim();
    const url = cloudUrl(raw);
    return url?.startsWith("https://") && !/\s/.test(raw) ? url : null;
  } catch {
    return null;
  }
}
