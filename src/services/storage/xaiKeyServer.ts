import fs from "node:fs";
import path from "node:path";

const PLACEHOLDER = "your-xai-api-key-here";

function parseXaiKeyFromEnvFile(contents: string): string | undefined {
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (!trimmed.startsWith("XAI_API_KEY=")) continue;
    const raw = trimmed.slice("XAI_API_KEY=".length).trim();
    const value =
      (raw.startsWith("\"") && raw.endsWith("\"")) ||
      (raw.startsWith("'") && raw.endsWith("'"))
        ? raw.slice(1, -1)
        : raw;
    if (!value || value === PLACEHOLDER) return undefined;
    return value;
  }
  return undefined;
}

export function getPreferredXaiKey(): string | undefined {
  if (process.env.XAI_API_KEY?.trim()) {
    return process.env.XAI_API_KEY.trim();
  }

  const envPath = path.join(process.cwd(), ".env.local");
  try {
    const fileKey = parseXaiKeyFromEnvFile(fs.readFileSync(envPath, "utf8"));
    if (fileKey) return fileKey;
  } catch {
    // Ignore missing/unreadable env file
  }
  return undefined;
}

export function hasPreferredXaiKey(): boolean {
  const key = getPreferredXaiKey();
  return Boolean(key && key.length > 12);
}
