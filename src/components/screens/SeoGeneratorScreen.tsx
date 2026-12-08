import React, { useMemo, useRef, useState } from 'react';
import { ExternalLink, Globe, Link2, RotateCcw, Search, Sparkles, Wand2 } from 'lucide-react';
import { parseSeoStream, streamSeoGeneration } from '../../services/geminiService';
import { saveHistoryItem } from '../../services/historyService';
import {
  SUPPORTED_LANGUAGES,
  type GroundingSource,
  type SeoSections,
  type UserAccount,
} from '../../types';
import { SeoResultsView } from '../SeoResultsView';

interface SeoGeneratorScreenProps {
  user: UserAccount;
  onHistorySaved: () => void;
}

const SAMPLE_TOPICS = [
  'How I grew a faceless tech channel from 0 to 100K subscribers in 90 days',
  'iPhone 17 Pro Max 30-day honest review & camera comparison',
  'Morning productivity routine for software engineers (no fluff)',
];

function detectPlatform(input: string): string | null {
  const lower = input.toLowerCase();
  if (!/https?:\/\//i.test(lower)) return null;
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'YouTube Link';
  if (lower.includes('tiktok.com')) return 'TikTok Link';
  if (lower.includes('instagram.com')) return 'Instagram Link';
  if (lower.includes('facebook.com') || lower.includes('fb.watch')) return 'Facebook Link';
  return 'Web Link';
}

export const SeoGeneratorScreen: React.FC<SeoGeneratorScreenProps> = ({ user, onHistorySaved }) => {
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState(user.defaultLanguage || 'English');
  const [useSearch, setUseSearch] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [result, setResult] = useState<SeoSections | null>(null);
  const [sources, setSources] = useState<GroundingSource[]>([]);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const detectedPlatform = useMemo(() => detectPlatform(input), [input]);

  const handleGenerate = async (overrideInput?: string) => {
    const query = (overrideInput ?? input).trim();
    if (!query) {
      setError('Please paste a social video link or type a video title or topic.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setSources([]);
    setIsStreaming(true);
    setResult({ titles: [], description: '', hashtags: [], keywords: [], rawText: '' });

    try {
      const { seo: finalResult, sources: foundSources } = await streamSeoGeneration({
        input: query,
        language,
        useSearch,
        signal: controller.signal,
        onChunk: (accumulated) => {
          setResult(parseSeoStream(accumulated));
        },
      });

      setResult(finalResult);
      setSources(foundSources);

      if (finalResult.titles.length > 0 || finalResult.description.length > 0) {
        await saveHistoryItem({
          id: `seo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          userId: user.id,
          type: 'seo',
          title: finalResult.titles[0] || query.slice(0, 70),
          subtitle: query.slice(0, 120),
          language,
          createdAt: Date.now(),
          seo: finalResult,
          sources: foundSources,
        });
        onHistorySaved();
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError(
        err instanceof Error
          ? err.message
          : 'Could not generate SEO metadata. Please try again.'
      );
    } finally {
      setIsStreaming(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            SEO Generator
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            Paste a link from YouTube, TikTok, Instagram, or Facebook—or describe your video topic.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setUseSearch((prev) => !prev)}
            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
              useSearch
                ? 'bg-violet-600/30 border-violet-400/60 text-white'
                : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Live Search Grounding</span>
          </button>

          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-violet-300 shrink-0" />
            <label htmlFor="seo-lang-select" className="sr-only">
              Output Language
            </label>
            <select
              id="seo-lang-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="glass-input min-h-[42px] rounded-xl px-3.5 text-sm text-white bg-[#0b0e20]"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.value} value={lang.value} className="bg-[#0b0e20] text-white">
                  {lang.label} ({lang.native})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Input Card */}
      <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-violet-300" />
            <span>Link or Topic Input</span>
          </span>
          {detectedPlatform && (
            <span className="text-violet-300 font-medium">{detectedPlatform} detected</span>
          )}
        </div>

        <textarea
          rows={3}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Paste a YouTube / TikTok / Instagram / Facebook URL, or enter your video title, topic, or script idea..."
          className="glass-input w-full rounded-2xl p-4 text-sm sm:text-base text-white placeholder:text-slate-500 resize-y"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">Try:</span>
            {SAMPLE_TOPICS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setInput(sample);
                  handleGenerate(sample);
                }}
                className="text-left text-xs px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-slate-300 hover:text-white transition-colors truncate max-w-[230px]"
              >
                {sample}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => handleGenerate()}
            disabled={isStreaming}
            className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-violet-500 to-rose-500 hover:brightness-110 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg shadow-violet-900/40 transition-all active:scale-[0.99] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-4 h-4" />
            <span>{isStreaming ? 'Generating SEO...' : 'Generate SEO Pack'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="glass-panel rounded-2xl p-5 border-rose-400/35 bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <p className="text-sm text-rose-200">{error}</p>
          <button
            type="button"
            onClick={() => handleGenerate()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/40 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {result || isStreaming ? (
        <div className="space-y-4">
          <SeoResultsView
            result={result}
            isStreaming={isStreaming}
            onRegenerate={() => handleGenerate()}
            language={language}
          />
          {sources.length > 0 && (
            <div className="glass-panel-subtle rounded-2xl p-4 space-y-2">
              <p className="text-xs font-medium text-slate-300">Search Grounding Sources</p>
              <div className="flex flex-wrap gap-2">
                {sources.map((src) => (
                  <a
                    key={src.uri}
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/10 text-xs text-violet-200 max-w-xs truncate transition-colors"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate">{src.title}</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="glass-panel-subtle rounded-3xl p-8 sm:p-10 text-center space-y-2.5">
          <div className="mx-auto w-11 h-11 rounded-2xl bg-violet-500/15 border border-violet-400/25 flex items-center justify-center text-violet-300">
            <Sparkles className="w-5 h-5" />
          </div>
          <h2 className="text-base font-semibold text-white">Ready to optimize your next video</h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Get 5 click-worthy titles, a search-rich description, 20–30 hashtags, and YouTube tags streamed live in your chosen language.
          </p>
        </div>
      )}
    </div>
  );
};
