import fs from "node:fs";
import path from "node:path";

const PLACEHOLDER = "your-xai-api-key-here";
const OPENAI_PLACEHOLDER = "your-openai-api-key-here";

function parseKeyFromEnvFile(contents: string, keyName: "OPENAI_API_KEY" | "XAI_API_KEY"): string | undefined {
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (!trimmed.startsWith(`${keyName}=`)) continue;
    const raw = trimmed.slice(`${keyName}=`.length).trim();
    const value =
      (raw.startsWith("\"") && raw.endsWith("\"")) ||
      (raw.startsWith("'") && raw.endsWith("'"))
        ? raw.slice(1, -1)
        : raw;
    if (!value || value === PLACEHOLDER || value === OPENAI_PLACEHOLDER) return undefined;
    return value;
  }
  return undefined;
}

export function getPreferredXaiKey(): string | undefined {
  if (process.env.OPENAI_API_KEY?.trim()) {
    return process.env.OPENAI_API_KEY.trim();
  }
  if (process.env.XAI_API_KEY?.trim()) {
    return process.env.XAI_API_KEY.trim();
  }

  const envPath = path.join(process.cwd(), ".env.local");
  try {
    const fileContents = fs.readFileSync(envPath, "utf8");
    const openAiKey = parseKeyFromEnvFile(fileContents, "OPENAI_API_KEY");
    if (openAiKey) return openAiKey;
    const xaiKey = parseKeyFromEnvFile(fileContents, "XAI_API_KEY");
    if (xaiKey) return xaiKey;
  } catch {
    // Ignore missing/unreadable env file
  }
  return undefined;
}

export function hasPreferredXaiKey(): boolean {
  const key = getPreferredXaiKey();
  return Boolean(key && key.length > 12);
}
