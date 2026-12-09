import type { GroundingSource, SeoSections } from '../types';

export function parseSeoStream(raw: string): SeoSections {
  const clean = raw.replace(/\r\n/g, '\n');

  const extractSection = (startMarker: string, nextMarkers: string[]): string => {
    const startIdx = clean.indexOf(startMarker);
    if (startIdx === -1) return '';
    const contentStart = startIdx + startMarker.length;
    let contentEnd = clean.length;
    for (const marker of nextMarkers) {
      const idx = clean.indexOf(marker, contentStart);
      if (idx !== -1 && idx < contentEnd) {
        contentEnd = idx;
      }
    }
    return clean.slice(contentStart, contentEnd).trim();
  };

  const titlesRaw = extractSection('===TITLES===', ['===DESCRIPTION===', '===HASHTAGS===', '===KEYWORDS===']);
  const descriptionRaw = extractSection('===DESCRIPTION===', ['===HASHTAGS===', '===KEYWORDS===']);
  const hashtagsRaw = extractSection('===HASHTAGS===', ['===KEYWORDS===']);
  const keywordsRaw = extractSection('===KEYWORDS===', []);

  const titles = titlesRaw
    .split('\n')
    .map((line) => line.replace(/^\s*(?:\d+[\.\)]\s*|[-*•]\s*)/, '').trim())
    .filter((line) => line.length > 0 && !line.startsWith('==='));

  const hashtags = Array.from(
    new Set(
      (hashtagsRaw.match(/#[\p{L}\p{N}_-]+/gu) ?? [])
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 1)
    )
  );

  const keywords = Array.from(
    new Set(
      keywordsRaw
        .split(/[,\n]+/)
        .map((kw) => kw.replace(/^\s*(?:\d+[\.\)]\s*|[-*•#]\s*)/, '').trim())
        .filter((kw) => kw.length > 0 && !kw.startsWith('==='))
    )
  );

  return {
    titles,
    description: descriptionRaw,
    hashtags,
    keywords,
    rawText: clean,
  };
}

interface SseStreamOutput {
  text: string;
  sources: GroundingSource[];
}

async function consumeSseStream(
  url: string,
  body: Record<string, unknown>,
  onChunk: (fullText: string) => void,
  signal?: AbortSignal
): Promise<SseStreamOutput> {
  const performRequest = async (): Promise<SseStreamOutput> => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });

    if (!response.ok) {
      let msg = `Request failed (${response.status})`;
      try {
        const data = await response.json();
        if (data?.error) msg = data.error;
      } catch {
        // Use fallback status text
      }
      const err = new Error(msg) as Error & { status?: number };
      err.status = response.status;
      throw err;
    }

    if (!response.body) {
      throw new Error('Streaming response is not available in this browser.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';
    let sources: GroundingSource[] = [];

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';

      for (const evt of events) {
        const line = evt.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue;
        const jsonStr = line.slice(6).trim();
        if (!jsonStr) continue;
        const parsed = JSON.parse(jsonStr) as {
          chunk?: string;
          error?: string;
          status?: number;
          done?: boolean;
          sources?: GroundingSource[];
        };
        if (parsed.error) {
          const err = new Error(parsed.error) as Error & { status?: number };
          err.status = parsed.status ?? 500;
          throw err;
        }
        if (parsed.chunk) {
          accumulated += parsed.chunk;
          onChunk(accumulated);
        }
        if (Array.isArray(parsed.sources)) {
          sources = parsed.sources;
        }
      }
    }

    return { text: accumulated, sources };
  };

  try {
    return await performRequest();
  } catch (err) {
    if (signal?.aborted) throw err;
    const status = (err as { status?: number }).status;
    if (status && status < 500 && status !== 429) {
      throw err;
    }
    await new Promise((r) => setTimeout(r, 650));
    return await performRequest();
  }
}

export async function streamSeoGeneration(params: {
  input: string;
  language: string;
  useSearch?: boolean;
  onChunk: (accumulated: string) => void;
  signal?: AbortSignal;
}): Promise<{ seo: SeoSections; sources: GroundingSource[] }> {
  const { text, sources } = await consumeSseStream(
    '/api/gemini/seo',
    { input: params.input, language: params.language, useSearch: params.useSearch },
    params.onChunk,
    params.signal
  );
  return { seo: parseSeoStream(text), sources };
}

export async function streamMediaSeoGeneration(params: {
  base64Data: string;
  mimeType: string;
  fileName: string;
  note: string;
  language: string;
  onChunk: (accumulated: string) => void;
  signal?: AbortSignal;
}): Promise<SeoSections> {
  const { text } = await consumeSseStream(
    '/api/gemini/media-seo',
    {
      base64Data: params.base64Data,
      mimeType: params.mimeType,
      fileName: params.fileName,
      note: params.note,
      language: params.language,
    },
    params.onChunk,
    params.signal
  );
  return parseSeoStream(text);
}

export async function streamTrendsResearch(params: {
  niche: string;
  language: string;
  onChunk: (accumulated: string) => void;
  signal?: AbortSignal;
}): Promise<{ markdown: string; sources: GroundingSource[] }> {
  const { text, sources } = await consumeSseStream(
    '/api/gemini/trends',
    { niche: params.niche, language: params.language },
    params.onChunk,
    params.signal
  );
  return { markdown: text, sources };
}

export async function streamScriptBlueprint(params: {
  topic: string;
  format: string;
  duration: string;
  language: string;
  onChunk: (accumulated: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const { text } = await consumeSseStream(
    '/api/gemini/script',
    {
      topic: params.topic,
      format: params.format,
      duration: params.duration,
      language: params.language,
    },
    params.onChunk,
    params.signal
  );
  return text;
}

export async function streamChatReply(params: {
  history: Array<{ role: 'user' | 'model'; text: string }>;
  message: string;
  language: string;
  useSearch?: boolean;
  userName?: string;
  attachment?: { base64Data: string; mimeType: string };
  onChunk: (accumulated: string) => void;
  signal?: AbortSignal;
}): Promise<{ text: string; sources: GroundingSource[] }> {
  return await consumeSseStream(
    '/api/gemini/chat',
    {
      history: params.history,
      message: params.message,
      language: params.language,
      useSearch: params.useSearch,
      userName: params.userName,
      attachment: params.attachment,
    },
    params.onChunk,
    params.signal
  );
}

async function postJsonWithRetry<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const callApi = async () => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data?.error || `Request failed (${res.status})`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return data as T;
  };

  try {
    return await callApi();
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status && status < 500 && status !== 429) {
      throw err;
    }
    await new Promise((r) => setTimeout(r, 650));
    return await callApi();
  }
}

export async function transcribeAudioFile(params: {
  base64Data: string;
  mimeType: string;
  fileName: string;
  language: string;
}): Promise<{ transcript: string }> {
  return await postJsonWithRetry('/api/gemini/transcribe', params);
}

export async function generateSpeechAudio(params: {
  text: string;
  voiceName: string;
  language: string;
  style: string;
  mode?: 'single' | 'dual';
  speakerOneName?: string;
  speakerTwoName?: string;
  speakerTwoVoice?: string;
}): Promise<{ audioBase64: string; mimeType: string }> {
  return await postJsonWithRetry('/api/gemini/tts', params);
}

export async function semanticSearchHistory(params: {
  query: string;
  candidates: Array<{ id: string; text: string }>;
}): Promise<{ rankedIds: Array<{ id: string; score: number }> }> {
  return await postJsonWithRetry('/api/gemini/semantic-search', params);
}
