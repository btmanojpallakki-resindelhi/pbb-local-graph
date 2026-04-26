import { getPreferredXaiKey } from "@/services/storage/xaiKeyServer";

const DEFAULT_BASE_URL = "https://api.x.ai/v1";
const DEFAULT_EMBED_MODEL = "text-embedding-3-small";

interface EmbeddingResponse {
  data?: Array<{ embedding?: number[] }>;
}

function getEmbeddingConfig() {
  const apiKey = getPreferredXaiKey();
  if (!apiKey) {
    throw new Error("XAI_API_KEY is not configured.");
  }

  return {
    apiKey,
    baseUrl: process.env.XAI_BASE_URL?.trim() || DEFAULT_BASE_URL,
    model: process.env.XAI_EMBEDDING_MODEL?.trim() || DEFAULT_EMBED_MODEL,
  };
}

export async function generateXaiEmbedding(input: string) {
  const { apiKey, baseUrl, model } = getEmbeddingConfig();
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/embeddings`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      input,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`xAI embedding request failed (${response.status}): ${text.slice(0, 300)}`);
  }

  const payload = (await response.json()) as EmbeddingResponse;
  const embedding = payload.data?.[0]?.embedding;
  if (!Array.isArray(embedding) || embedding.length === 0) {
    throw new Error("xAI embedding response did not include a vector.");
  }

  return { embedding, model };
}
