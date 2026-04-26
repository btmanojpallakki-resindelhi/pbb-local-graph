import { promises as fs } from "node:fs";
import path from "node:path";

const XAI_KEY_PREFIXES = ["xai-", "gsk_", "sk-"];
const XAI_KEY_PLACEHOLDER = "your-xai-api-key-here";

export function getEnvLocalPath(): string {
  return path.join(process.cwd(), ".env.local");
}

export function isValidXaiKey(key: string | null | undefined): boolean {
  if (!key) return false;
  const trimmed = key.trim();
  if (!trimmed || trimmed === XAI_KEY_PLACEHOLDER) return false;
  return XAI_KEY_PREFIXES.some((prefix) => trimmed.startsWith(prefix)) && trimmed.length > 12;
}

export function maskXaiKey(key: string | null | undefined): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (trimmed.length <= 8) return "••••";
  return `${"•".repeat(Math.max(8, trimmed.length - 4))}${trimmed.slice(-4)}`;
}

async function readEnvLocalFile(): Promise<string> {
  const envPath = getEnvLocalPath();
  try {
    return await fs.readFile(envPath, "utf8");
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "ENOENT"
    ) {
      return "";
    }
    throw error;
  }
}

export async function readStoredXaiKey(): Promise<string | null> {
  const contents = await readEnvLocalFile();
  const lines = contents.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (!trimmed.startsWith("XAI_API_KEY=")) continue;
    const rawValue = trimmed.slice("XAI_API_KEY=".length).trim();
    const unquoted =
      (rawValue.startsWith("\"") && rawValue.endsWith("\"")) ||
      (rawValue.startsWith("'") && rawValue.endsWith("'"))
        ? rawValue.slice(1, -1)
        : rawValue;
    return unquoted || null;
  }
  return null;
}

export async function writeXaiKeyToEnvLocal(key: string | null): Promise<void> {
  const envPath = getEnvLocalPath();
  const existing = await readEnvLocalFile();
  const lines = existing ? existing.split(/\r?\n/) : [];

  const nextLines: string[] = [];
  let handled = false;

  for (const line of lines) {
    if (/^\s*XAI_API_KEY\s*=/.test(line)) {
      if (!handled && key) {
        nextLines.push(`XAI_API_KEY=${key}`);
      }
      handled = true;
      continue;
    }
    nextLines.push(line);
  }

  if (!handled && key) {
    if (nextLines.length > 0 && nextLines[nextLines.length - 1]?.trim() !== "") {
      nextLines.push("");
    }
    nextLines.push(`XAI_API_KEY=${key}`);
  }

  const normalized = nextLines.join("\n").replace(/\n{3,}/g, "\n\n");
  const finalContents = normalized.length > 0 ? `${normalized}\n` : "";
  await fs.writeFile(envPath, finalContents, "utf8");
}
