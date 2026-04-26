import { NextResponse } from "next/server";
import { getPreferredXaiKey } from "@/services/storage/xaiKeyServer";

export const runtime = "nodejs";

const DEFAULT_MODEL = "text-embedding-3-small";
const DEFAULT_BASE_URL = "https://api.x.ai/v1";

export async function GET() {
  const key = getPreferredXaiKey();
  const configured = Boolean(key && key.length > 12);
  const model = process.env.XAI_EMBEDDING_MODEL?.trim() || DEFAULT_MODEL;
  const baseUrl = process.env.XAI_BASE_URL?.trim() || DEFAULT_BASE_URL;

  return NextResponse.json({
    configured,
    mode: configured ? "true-vector" : "local-fallback",
    label: configured ? "True vector (xAI)" : "Local fallback",
    model,
    baseUrl,
    reason: configured ? "xAI key detected" : "xAI key not configured",
  });
}
