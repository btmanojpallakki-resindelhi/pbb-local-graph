import { NextRequest, NextResponse } from "next/server";
import {
  getEnvLocalPath,
  isValidXaiKey,
  maskXaiKey,
  readStoredXaiKey,
  writeXaiKeyToEnvLocal,
} from "@/services/storage/envLocalServer";

export const runtime = "nodejs";

function buildResponse(key: string | null) {
  const configured = isValidXaiKey(key);
  return {
    configured,
    maskedKey: configured ? maskXaiKey(key) : null,
    envPath: getEnvLocalPath(),
  };
}

export async function GET() {
  try {
    const storedKey = await readStoredXaiKey();
    return NextResponse.json(buildResponse(storedKey));
  } catch (error) {
    return NextResponse.json(
      {
        configured: false,
        error: error instanceof Error ? error.message : "Failed to read .env.local",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const key = typeof body?.key === "string" ? body.key.trim() : "";

    if (!isValidXaiKey(key)) {
      return NextResponse.json({ error: "Invalid xAI/Grok API key format." }, { status: 400 });
    }

    await writeXaiKeyToEnvLocal(key);
    process.env.XAI_API_KEY = key;

    return NextResponse.json(buildResponse(key));
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to save xAI API key",
      },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    await writeXaiKeyToEnvLocal(null);
    delete process.env.XAI_API_KEY;
    return NextResponse.json(buildResponse(null));
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to remove xAI API key",
      },
      { status: 500 }
    );
  }
}
