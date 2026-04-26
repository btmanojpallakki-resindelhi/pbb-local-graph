import { NextResponse } from "next/server";
import { getPreferredXaiKey } from "@/services/storage/xaiKeyServer";

export const runtime = "nodejs";

const DEFAULT_MODEL = "text-embedding-3-small";
const DEFAULT_XAI_BASE_URL = "https://api.x.ai/v1";
const DEFAULT_GROQ_BASE_URL = "https://api.groq.com/openai/v1";
const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";

function inferProvider(key: string | undefined) {
  if (!key) {
    return { provider: "none", label: "Local fallback", reason: "No embedding key configured" };
  }
  if (key.startsWith("gsk_")) {
    return { provider: "groq", label: "True vector (Groq/OpenAI API)", reason: "Groq key detected" };
  }
  if (key.startsWith("sk-")) {
    return { provider: "openai", label: "True vector (OpenAI)", reason: "OpenAI key detected" };
  }
  if (key.startsWith("xai-")) {
    return { provider: "xai", label: "True vector (xAI)", reason: "xAI key detected" };
  }
  return { provider: "unknown", label: "True vector (custom)", reason: "Embedding key detected" };
}

export async function GET() {
  const key = getPreferredXaiKey();
  const configured = Boolean(key && key.length > 12);
  const model = process.env.XAI_EMBEDDING_MODEL?.trim() || DEFAULT_MODEL;
  const provider = inferProvider(key);
  const inferredBaseUrl =
    provider.provider === "groq"
      ? DEFAULT_GROQ_BASE_URL
      : provider.provider === "openai"
        ? DEFAULT_OPENAI_BASE_URL
        : DEFAULT_XAI_BASE_URL;
  const baseUrl = process.env.XAI_BASE_URL?.trim() || inferredBaseUrl;

  return NextResponse.json({
    configured,
    mode: configured ? "true-vector" : "local-fallback",
    label: configured ? provider.label : "Local fallback",
    model,
    baseUrl,
    reason: configured ? provider.reason : "xAI/OpenAI key not configured",
    provider: provider.provider,
  });
}
