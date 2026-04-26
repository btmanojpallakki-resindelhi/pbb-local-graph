import { getPreferredXaiKey } from "@/services/storage/xaiKeyServer";

const XAI_BASE_URL = "https://api.x.ai/v1";
const GROQ_BASE_URL = "https://api.groq.com/openai/v1";
const OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_EMBED_MODEL = "text-embedding-3-small";

const EMBEDDING_MODEL_HINTS = [
  "text-embedding-3-small",
  "text-embedding-3-large",
  "text-embedding",
  "embedding",
  "nomic",
];

interface EmbeddingResponse {
  data?: Array<{ embedding?: number[] }>;
}

interface ModelListResponse {
  data?: Array<{ id?: string }>;
}

const modelCache = new Map<string, string>();

function inferBaseUrlFromKey(apiKey: string) {
  if (apiKey.startsWith("gsk_")) return GROQ_BASE_URL;
  if (apiKey.startsWith("sk-")) return OPENAI_BASE_URL;
  return XAI_BASE_URL;
}

function getEmbeddingConfig() {
  const apiKey = getPreferredXaiKey();
  if (!apiKey) {
    throw new Error("XAI_API_KEY is not configured.");
  }

  const explicitBaseUrl = process.env.XAI_BASE_URL?.trim();
  const explicitModel = process.env.XAI_EMBEDDING_MODEL?.trim();
  const baseUrl = explicitBaseUrl || inferBaseUrlFromKey(apiKey);

  return {
    apiKey,
    baseUrl,
    model: explicitModel || DEFAULT_EMBED_MODEL,
    explicitModelSet: Boolean(explicitModel),
  };
}

async function fetchAvailableModels(baseUrl: string, apiKey: string) {
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/models`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`model discovery failed (${response.status}): ${text.slice(0, 200)}`);
  }

  const payload = (await response.json()) as ModelListResponse;
  return (payload.data ?? [])
    .map((item) => item.id?.trim())
    .filter((item): item is string => Boolean(item));
}

function pickEmbeddingModel(modelIds: string[]) {
  const lowered = modelIds.map((id) => ({ id, lower: id.toLowerCase() }));
  for (const hint of EMBEDDING_MODEL_HINTS) {
    const found = lowered.find((item) => item.lower.includes(hint));
    if (found) return found.id;
  }
  return null;
}

async function resolveEmbeddingModel(baseUrl: string, apiKey: string, fallbackModel: string) {
  const cacheKey = `${baseUrl}::${apiKey.slice(0, 6)}`;
  const cached = modelCache.get(cacheKey);
  if (cached) return cached;

  try {
    const ids = await fetchAvailableModels(baseUrl, apiKey);
    const chosen = pickEmbeddingModel(ids) || fallbackModel;
    modelCache.set(cacheKey, chosen);
    return chosen;
  } catch {
    modelCache.set(cacheKey, fallbackModel);
    return fallbackModel;
  }
}

export async function generateXaiEmbedding(input: string) {
  const { apiKey, baseUrl, model, explicitModelSet } = getEmbeddingConfig();
  const resolvedModel = explicitModelSet
    ? model
    : await resolveEmbeddingModel(baseUrl, apiKey, model);

  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/embeddings`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: resolvedModel,
      input,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`embedding request failed (${response.status}) [${baseUrl} / ${resolvedModel}]: ${text.slice(0, 300)}`);
  }

  const payload = (await response.json()) as EmbeddingResponse;
  const embedding = payload.data?.[0]?.embedding;
  if (!Array.isArray(embedding) || embedding.length === 0) {
    throw new Error("xAI embedding response did not include a vector.");
  }

  return { embedding, model: resolvedModel };
}
