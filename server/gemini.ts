import { GoogleGenAI, Modality, ThinkingLevel, type Content } from '@google/genai';

function createClient(apiVersion?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

let sharedAi: GoogleGenAI | null = null;
let sharedLiveAi: GoogleGenAI | null = null;

export function getAi(): GoogleGenAI {
  if (!sharedAi) {
    sharedAi = createClient();
  }
  return sharedAi;
}

export function getTtsAi(): GoogleGenAI {
  return getLiveAi();
}

export function getLiveAi(): GoogleGenAI {
  if (!sharedLiveAi) {
    sharedLiveAi = createClient('v1beta');
  }
  return sharedLiveAi;
}

export { Modality, ThinkingLevel };

export interface FriendlyApiError {
  status: number;
  message: string;
  retryable: boolean;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export function extractGroundingSources(response: unknown): GroundingSource[] {
  const chunks = (
    response as {
      candidates?: Array<{
        groundingMetadata?: {
          groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
        };
      }>;
    }
  )?.candidates?.[0]?.groundingMetadata?.groundingChunks;

  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const results: GroundingSource[] = [];
  for (const ch of chunks) {
    const uri = ch?.web?.uri;
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    results.push({
      uri,
      title: ch?.web?.title || uri,
    });
  }
  return results;
}

export function parseGeminiError(err: unknown): FriendlyApiError {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('not configured')) {
    return {
      status: 401,
      message: 'Your Gemini API key is missing or invalid. Please check it in Settings > Secrets.',
      retryable: false,
    };
  }
  if (lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'Access was denied for this request. Please verify your Gemini API key in Settings > Secrets.',
      retryable: false,
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Gemini API is momentarily rate-limited. Please wait a few seconds and retry.',
      retryable: true,
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'The requested Gemini model was temporarily unavailable. Please try again.',
      retryable: false,
    };
  }
  if (
    lower.includes('503') ||
    lower.includes('500') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('fetch failed') ||
    lower.includes('econnreset')
  ) {
    return {
      status: 503,
      message: 'Gemini service is momentarily busy. Please retry in a moment.',
      retryable: true,
    };
  }

  return {
    status: 500,
    message: raw || 'Something went wrong while communicating with Gemini.',
    retryable: true,
  };
}

export async function withSingleRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const parsed = parseGeminiError(err);
    if (!parsed.retryable) {
      throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 650));
    return await fn();
  }
}

export const SEO_OUTPUT_INSTRUCTIONS = `You are TubeBoost, an elite YouTube SEO strategist and viral packaging specialist.
Generate YouTube SEO metadata strictly in the requested target language.
Follow this EXACT output structure with the exact section delimiters below and nothing before ===TITLES===:

===TITLES===
1. [High-CTR SEO title 1]
2. [High-CTR SEO title 2]
3. [High-CTR SEO title 3]
4. [High-CTR SEO title 4]
5. [High-CTR SEO title 5]
===DESCRIPTION===
[Write a compelling, search-optimized YouTube video description in the target language. Start with a strong 2-sentence keyword-rich hook, then a clear breakdown of what viewers will learn/watch, sample chapter markers if relevant, and an engaging call-to-action to subscribe.]
===HASHTAGS===
[Provide 22 to 28 relevant hashtags separated by spaces, all starting with #, mixing broad discovery tags and niche long-tail tags]
===KEYWORDS===
[Provide 20 to 25 comma-separated YouTube search tags/keywords optimized for search ranking, no # symbols]`;

export function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s]+/gi);
  return matches ? matches.slice(0, 5) : [];
}

export function mapChatHistory(history: Array<{ role: 'user' | 'model'; text: string }>): Content[] {
  return history
    .filter((m) => m.text && m.text.trim().length > 0)
    .map((m) => ({
      role: m.role,
      parts: [{ text: m.text }],
    }));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}
