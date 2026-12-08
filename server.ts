import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import { createServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  extractGroundingSources,
  extractUrls,
  getAi,
  getTtsAi,
  mapChatHistory,
  parseGeminiError,
  SEO_OUTPUT_INSTRUCTIONS,
  ThinkingLevel,
  withSingleRetry,
  type GroundingSource,
} from './server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '25mb' }));

function initSse(res: Response) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
}

function sendSse(res: Response, payload: Record<string, unknown>) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/gemini/seo', async (req: Request, res: Response) => {
  const { input, language, useSearch } = req.body as {
    input?: string;
    language?: string;
    useSearch?: boolean;
  };
  const cleanInput = (input ?? '').trim();
  const targetLanguage = (language ?? 'English').trim() || 'English';

  if (!cleanInput) {
    res.status(400).json({ error: 'Please enter a video link, title, or topic.' });
    return;
  }

  initSse(res);

  try {
    const ai = getAi();
    const urls = extractUrls(cleanInput);
    const hasUrls = urls.length > 0;
    const enableTools = hasUrls || Boolean(useSearch);

    const userPrompt = hasUrls
      ? `Analyze this creator link and context, extract or infer the core topic, audience, and niche, and generate complete YouTube SEO metadata in ${targetLanguage}:\n\n${cleanInput}`
      : `Generate complete, high-converting YouTube SEO metadata in ${targetLanguage} for this topic/title:\n\n${cleanInput}`;

    const runStream = async (withTools: boolean) => {
      const tools: Array<Record<string, unknown>> = [];
      if (hasUrls) tools.push({ urlContext: {} });
      if (hasUrls || useSearch) tools.push({ googleSearch: {} });

      return await ai.models.generateContentStream({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: {
          systemInstruction: SEO_OUTPUT_INSTRUCTIONS,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          ...(withTools && tools.length > 0 ? { tools } : {}),
        },
      });
    };

    let stream;
    try {
      stream = await withSingleRetry(() => runStream(enableTools));
    } catch (toolErr) {
      if (enableTools) {
        stream = await withSingleRetry(() => runStream(false));
      } else {
        throw toolErr;
      }
    }

    const sources: GroundingSource[] = [];
    const seen = new Set<string>();

    for await (const chunk of stream) {
      if (chunk.text) {
        sendSse(res, { chunk: chunk.text });
      }
      for (const s of extractGroundingSources(chunk)) {
        if (!seen.has(s.uri)) {
          seen.add(s.uri);
          sources.push(s);
        }
      }
    }

    sendSse(res, { done: true, sources });
    res.end();
  } catch (err) {
    const parsed = parseGeminiError(err);
    sendSse(res, { error: parsed.message, status: parsed.status });
    res.end();
  }
});

app.post('/api/gemini/media-seo', async (req: Request, res: Response) => {
  const { base64Data, mimeType, fileName, note, language } = req.body as {
    base64Data?: string;
    mimeType?: string;
    fileName?: string;
    note?: string;
    language?: string;
  };

  if (!base64Data || !mimeType) {
    res.status(400).json({ error: 'Please upload a valid image or video file.' });
    return;
  }

  const targetLanguage = (language ?? 'English').trim() || 'English';
  initSse(res);

  try {
    const ai = getAi();
    const mediaDescription = mimeType.startsWith('video/')
      ? 'uploaded video clip'
      : 'uploaded image or video storyboard';

    const promptText = [
      `Analyze the visual details, subject, mood, setting, actions, and potential hook of this ${mediaDescription} (${fileName ?? 'media'}).`,
      note?.trim() ? `Creator notes: ${note.trim()}` : '',
      `Generate complete, high-CTR YouTube SEO metadata in ${targetLanguage}.`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const stream = await withSingleRetry(() =>
      ai.models.generateContentStream({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            { text: promptText },
          ],
        },
        config: {
          systemInstruction: SEO_OUTPUT_INSTRUCTIONS,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    for await (const chunk of stream) {
      if (chunk.text) {
        sendSse(res, { chunk: chunk.text });
      }
    }

    sendSse(res, { done: true });
    res.end();
  } catch (err) {
    const parsed = parseGeminiError(err);
    sendSse(res, { error: parsed.message, status: parsed.status });
    res.end();
  }
});

app.post('/api/gemini/trends', async (req: Request, res: Response) => {
  const { niche, language } = req.body as { niche?: string; language?: string };
  const cleanNiche = (niche ?? '').trim();
  const targetLanguage = (language ?? 'English').trim() || 'English';

  if (!cleanNiche) {
    res.status(400).json({ error: 'Please enter a niche, topic, or channel category.' });
    return;
  }

  initSse(res);

  try {
    const ai = getAi();
    const prompt = `Search the live web for current trending topics, viral angles, and rising viewer questions in the "${cleanNiche}" niche.
Write a crisp, actionable YouTube Trend Brief in ${targetLanguage} formatted in clean Markdown with these sections:
1. **Top 5 Trending Video Angles Right Now** (each with a clickable title idea and why viewers are searching it today)
2. **Rising Search Keywords** (bulleted list of 10+ long-tail search queries)
3. **Shorts Opportunity** (2 quick 30-second vertical video concepts riding current interest)`;

    const stream = await withSingleRetry(() =>
      ai.models.generateContentStream({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    const sources: GroundingSource[] = [];
    const seen = new Set<string>();

    for await (const chunk of stream) {
      if (chunk.text) {
        sendSse(res, { chunk: chunk.text });
      }
      for (const s of extractGroundingSources(chunk)) {
        if (!seen.has(s.uri)) {
          seen.add(s.uri);
          sources.push(s);
        }
      }
    }

    sendSse(res, { done: true, sources });
    res.end();
  } catch (err) {
    const parsed = parseGeminiError(err);
    sendSse(res, { error: parsed.message, status: parsed.status });
    res.end();
  }
});

app.post('/api/gemini/script', async (req: Request, res: Response) => {
  const { topic, format, duration, language } = req.body as {
    topic?: string;
    format?: string;
    duration?: string;
    language?: string;
  };
  const cleanTopic = (topic ?? '').trim();
  const targetLanguage = (language ?? 'English').trim() || 'English';

  if (!cleanTopic) {
    res.status(400).json({ error: 'Please enter your video topic or working title.' });
    return;
  }

  initSse(res);

  try {
    const ai = getAi();
    const prompt = `Create a complete YouTube production package in ${targetLanguage} for:
Topic: ${cleanTopic}
Format: ${format || 'Long-form YouTube Video'}
Target Length: ${duration || '5-8 minutes'}

Format clearly in Markdown:
### 1. Thumbnail Concept & 3-Word Overlay Text
- **3-Word Bold Text Options:** (3 punchy options)
- **Visual Scene & Framing:** (Exact facial expression, background contrast, focal subject, and color pairing so the creator can shoot or design it immediately)

### 2. First 15 Seconds (Retention Hook)
(Word-for-word spoken opening hook + pattern interrupt cue)

### 3. Full Script Outline & Spoken Beats
(Timestamped sections with spoken talking points and visual/B-roll cues)

### 4. End Screen & Subscribe CTA
(Natural closing line that drives viewers to the next video)`;

    const stream = await withSingleRetry(() =>
      ai.models.generateContentStream({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    for await (const chunk of stream) {
      if (chunk.text) {
        sendSse(res, { chunk: chunk.text });
      }
    }

    sendSse(res, { done: true });
    res.end();
  } catch (err) {
    const parsed = parseGeminiError(err);
    sendSse(res, { error: parsed.message, status: parsed.status });
    res.end();
  }
});

app.post('/api/gemini/chat', async (req: Request, res: Response) => {
  const { history, message, language, useSearch } = req.body as {
    history?: Array<{ role: 'user' | 'model'; text: string }>;
    message?: string;
    language?: string;
    useSearch?: boolean;
  };

  const cleanMessage = (message ?? '').trim();
  if (!cleanMessage) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const preferredLang = (language ?? 'English').trim() || 'English';
  initSse(res);

  try {
    const ai = getAi();
    const chat = ai.chats.create({
      model: 'gemini-4-hydrogen',
      history: mapChatHistory(history ?? []),
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        ...(useSearch ? { tools: [{ googleSearch: {} }] } : {}),
        systemInstruction: `You are TubeBoost AI, an expert YouTube growth strategist, SEO specialist, scriptwriter, and creative assistant.
You specialize in YouTube CTR optimization, retention hooks, title/thumbnail psychology, Shorts strategy, and content ideation, while also helping clearly with any general question the creator asks.
Respond cleanly using Markdown when helpful (headings, bullet lists, bold key terms). Unless the user writes in another language, default to ${preferredLang}.`,
      },
    });

    const stream = await withSingleRetry(() => chat.sendMessageStream({ message: cleanMessage }));
    const sources: GroundingSource[] = [];
    const seen = new Set<string>();

    for await (const chunk of stream) {
      if (chunk.text) {
        sendSse(res, { chunk: chunk.text });
      }
      for (const s of extractGroundingSources(chunk)) {
        if (!seen.has(s.uri)) {
          seen.add(s.uri);
          sources.push(s);
        }
      }
    }

    sendSse(res, { done: true, sources });
    res.end();
  } catch (err) {
    const parsed = parseGeminiError(err);
    sendSse(res, { error: parsed.message, status: parsed.status });
    res.end();
  }
});

app.post('/api/gemini/transcribe', async (req: Request, res: Response) => {
  const { base64Data, mimeType, fileName, language } = req.body as {
    base64Data?: string;
    mimeType?: string;
    fileName?: string;
    language?: string;
  };

  if (!base64Data || !mimeType) {
    res.status(400).json({ error: 'Please upload a valid audio file.' });
    return;
  }

  const targetLanguage = (language ?? 'English').trim() || 'English';

  try {
    const ai = getAi();
    const response = await withSingleRetry(() =>
      ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: `Transcribe this audio (${fileName ?? 'audio'}) accurately with clean paragraph breaks. If spoken in ${targetLanguage}, preserve the exact words in ${targetLanguage}.`,
            },
          ],
        },
      })
    );

    const transcript = (response.text ?? '').trim();
    if (!transcript) {
      res.status(502).json({
        error: 'No speech was detected in this audio file. Please try another recording.',
      });
      return;
    }

    res.json({ transcript });
  } catch (err) {
    const parsed = parseGeminiError(err);
    res.status(parsed.status).json({ error: parsed.message });
  }
});

app.post('/api/gemini/tts', async (req: Request, res: Response) => {
  const {
    text,
    voiceName,
    language,
    style,
    mode,
    speakerOneName,
    speakerTwoName,
    speakerTwoVoice,
  } = req.body as {
    text?: string;
    voiceName?: string;
    language?: string;
    style?: string;
    mode?: 'single' | 'dual';
    speakerOneName?: string;
    speakerTwoName?: string;
    speakerTwoVoice?: string;
  };

  const cleanText = (text ?? '').trim();
  if (!cleanText) {
    res.status(400).json({ error: 'Please enter the script or text you want to convert to speech.' });
    return;
  }

  const validVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
  const chosenVoice = validVoices.has(voiceName ?? '') ? (voiceName as string) : 'Kore';
  const secondVoice = validVoices.has(speakerTwoVoice ?? '') ? (speakerTwoVoice as string) : 'Puck';
  const targetLanguage = (language ?? 'English').trim() || 'English';
  const toneStyle = (style ?? 'Clear, engaging YouTube narrator').trim();

  try {
    const ttsAi = getTtsAi();

    if (mode === 'dual') {
      const s1 = (speakerOneName ?? 'Host').trim() || 'Host';
      const s2 = (speakerTwoName ?? 'Guest').trim() || 'Guest';

      const lines = cleanText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

      const parts = lines.map((line, idx) => {
        const lower = line.toLowerCase();
        const isSecond =
          lower.startsWith(`${s2.toLowerCase()}:`) ||
          (!lower.startsWith(`${s1.toLowerCase()}:`) && idx % 2 === 1);
        const speaker = isSecond ? s2 : s1;
        return {
          text: line,
          speechMetadata: {
            speaker,
            style: `${toneStyle}, natural podcast conversation in ${targetLanguage}`,
          },
        };
      });

      const response = await withSingleRetry(() =>
        ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-tts',
          contents: [
            {
              role: 'user',
              parts: parts.length > 0 ? parts : [{ text: cleanText }],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  {
                    speaker: s1,
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: chosenVoice } },
                  },
                  {
                    speaker: s2,
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: secondVoice } },
                  },
                ],
              },
            },
          },
        })
      );

      const part = response.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      const base64Audio = part?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({
          error: 'No audio was returned for this dialogue. Please check your script and retry.',
        });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: part?.inlineData?.mimeType ?? 'audio/wav',
      });
      return;
    }

    const response = await withSingleRetry(() =>
      ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: `${toneStyle}, spoken naturally in ${targetLanguage}`,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: chosenVoice },
            },
          },
        },
      })
    );

    const part = response.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    const base64Audio = part?.inlineData?.data;

    if (!base64Audio) {
      res.status(502).json({
        error: 'No audio was returned by Gemini TTS. Please adjust your text and retry.',
      });
      return;
    }

    res.json({
      audioBase64: base64Audio,
      mimeType: part?.inlineData?.mimeType ?? 'audio/wav',
    });
  } catch (err) {
    const parsed = parseGeminiError(err);
    res.status(parsed.status).json({ error: parsed.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist'));
  const httpServer = createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TubeBoost server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
