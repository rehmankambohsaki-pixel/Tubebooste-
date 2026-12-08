import React, { useRef, useState } from 'react';
import {
  Clapperboard,
  ExternalLink,
  Globe,
  RotateCcw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  streamScriptBlueprint,
  streamTrendsResearch,
} from '../../services/geminiService';
import { saveHistoryItem } from '../../services/historyService';
import {
  SUPPORTED_LANGUAGES,
  type GroundingSource,
  type UserAccount,
} from '../../types';
import { CopyButton } from '../CopyButton';

interface CreatorStudioScreenProps {
  user: UserAccount;
  onHistorySaved: () => void;
}

type StudioMode = 'trends' | 'script';

const SAMPLE_NICHES = ['Tech & AI Tools', 'Personal Finance', 'Gaming Shorts', 'Home Cooking'];

export const CreatorStudioScreen: React.FC<CreatorStudioScreenProps> = ({
  user,
  onHistorySaved,
}) => {
  const [mode, setMode] = useState<StudioMode>('trends');
  const [language, setLanguage] = useState(user.defaultLanguage || 'English');

  // Trends state
  const [niche, setNiche] = useState('');

  // Script state
  const [topic, setTopic] = useState('');
  const [format, setFormat] = useState<'Long-form YouTube Video' | 'YouTube Shorts'>('Long-form YouTube Video');
  const [duration, setDuration] = useState('5-8 minutes');

  // Shared output state
  const [isStreaming, setIsStreaming] = useState(false);
  const [output, setOutput] = useState('');
  const [sources, setSources] = useState<GroundingSource[]>([]);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleRunTrends = async (overrideNiche?: string) => {
    const query = (overrideNiche ?? niche).trim();
    if (!query) {
      setError('Please enter a niche or topic to research.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setOutput('');
    setSources([]);
    setIsStreaming(true);

    try {
      const res = await streamTrendsResearch({
        niche: query,
        language,
        signal: controller.signal,
        onChunk: (acc) => setOutput(acc),
      });

      setOutput(res.markdown);
      setSources(res.sources);

      if (res.markdown.trim()) {
        await saveHistoryItem({
          id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          userId: user.id,
          type: 'studio',
          title: `Trend Brief: ${query.slice(0, 65)}`,
          subtitle: `Live Web Trends · ${res.sources.length} sources`,
          language,
          createdAt: Date.now(),
          studioMarkdown: res.markdown,
          sources: res.sources,
        });
        onHistorySaved();
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError(
        err instanceof Error
          ? err.message
          : 'Could not fetch live trends right now. Please try again.'
      );
    } finally {
      setIsStreaming(false);
    }
  };

  const handleRunScript = async () => {
    const cleanTopic = topic.trim();
    if (!cleanTopic) {
      setError('Please enter your video topic or working title.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setOutput('');
    setSources([]);
    setIsStreaming(true);

    try {
      const text = await streamScriptBlueprint({
        topic: cleanTopic,
        format,
        duration,
        language,
        signal: controller.signal,
        onChunk: (acc) => setOutput(acc),
      });

      setOutput(text);

      if (text.trim()) {
        await saveHistoryItem({
          id: `scr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          userId: user.id,
          type: 'studio',
          title: `Script: ${cleanTopic.slice(0, 65)}`,
          subtitle: `${format} · ${duration}`,
          language,
          createdAt: Date.now(),
          studioMarkdown: text,
        });
        onHistorySaved();
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError(
        err instanceof Error
          ? err.message
          : 'Could not generate script right now. Please try again.'
      );
    } finally {
      setIsStreaming(false);
    }
  };

  const switchMode = (next: StudioMode) => {
    if (isStreaming) return;
    setMode(next);
    setError(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Trends &amp; Script Studio
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            Discover rising topics via live Google Search grounding or draft retention scripts &amp; thumbnail concepts.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Globe className="w-4 h-4 text-violet-300 shrink-0" />
          <select
            aria-label="Output Language"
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

      {/* Mode Switcher */}
      <div className="inline-grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl glass-panel">
        <button
          type="button"
          onClick={() => switchMode('trends')}
          className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
            mode === 'trends'
              ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white shadow-md'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          <span>Live Web Trends</span>
        </button>
        <button
          type="button"
          onClick={() => switchMode('script')}
          className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
            mode === 'script'
              ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white shadow-md'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Clapperboard className="w-4 h-4" />
          <span>Script &amp; Thumbnail</span>
        </button>
      </div>

      {/* Input Panel */}
      {mode === 'trends' ? (
        <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRunTrends();
              }}
              placeholder="Enter your niche (e.g. AI Productivity, Cricket Highlights, Budget Smartphones)..."
              className="glass-input flex-1 min-h-[46px] rounded-2xl px-4 text-sm text-white placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={() => handleRunTrends()}
              disabled={isStreaming}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-violet-500 to-rose-500 hover:brightness-110 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg shadow-violet-900/40 transition-all disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <TrendingUp className="w-4 h-4" />
              <span>{isStreaming ? 'Searching Live Web...' : 'Find Trending Topics'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">Popular niches:</span>
            {SAMPLE_NICHES.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setNiche(sample);
                  handleRunTrends(sample);
                }}
                className="text-xs px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-slate-300 hover:text-white transition-colors"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div>
            <label htmlFor="script-topic" className="block text-xs font-medium text-slate-300 mb-1.5">
              Video topic or working title
            </label>
            <textarea
              id="script-topic"
              rows={3}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Example: 7 Free AI Apps That Save Creators 10 Hours Every Week..."
              className="glass-input w-full rounded-2xl p-4 text-sm text-white placeholder:text-slate-500 resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-medium text-slate-300 mb-2">Format</p>
              <div className="grid grid-cols-2 gap-2">
                {(['Long-form YouTube Video', 'YouTube Shorts'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => {
                      setFormat(fmt);
                      setDuration(fmt === 'YouTube Shorts' ? '45-60 seconds' : '5-8 minutes');
                    }}
                    className={`min-h-[42px] px-3 rounded-xl text-xs font-medium border transition-colors ${
                      format === fmt
                        ? 'bg-violet-600/30 border-violet-400/60 text-white'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {fmt === 'Long-form YouTube Video' ? 'Long-form' : 'Shorts'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="script-duration" className="block text-xs font-medium text-slate-300 mb-2">
                Target length
              </label>
              <select
                id="script-duration"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="glass-input w-full min-h-[42px] rounded-xl px-3.5 text-sm text-white bg-[#0b0e20]"
              >
                <option value="45-60 seconds">45–60 seconds (Short)</option>
                <option value="3-5 minutes">3–5 minutes</option>
                <option value="5-8 minutes">5–8 minutes</option>
                <option value="10-15 minutes">10–15 minutes (Deep Dive)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleRunScript}
              disabled={isStreaming}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-violet-500 to-rose-500 hover:brightness-110 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg shadow-violet-900/40 transition-all disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isStreaming ? 'Writing Script...' : 'Generate Script & Thumbnail Idea'}</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="glass-panel rounded-2xl p-4 border-rose-400/35 bg-rose-500/10 flex items-center justify-between gap-4"
        >
          <p className="text-sm text-rose-200">{error}</p>
          <button
            type="button"
            onClick={() => (mode === 'trends' ? handleRunTrends() : handleRunScript())}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-rose-500/25 border border-rose-400/40 text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Output Area */}
      {isStreaming && !output ? (
        <div className="glass-panel rounded-3xl p-6 space-y-3" aria-busy="true">
          <div className="h-5 w-48 rounded skeleton-shimmer" />
          <div className="h-4 w-full rounded skeleton-shimmer" />
          <div className="h-4 w-5/6 rounded skeleton-shimmer" />
          <div className="h-4 w-11/12 rounded skeleton-shimmer" />
          <div className="h-4 w-2/3 rounded skeleton-shimmer" />
        </div>
      ) : output ? (
        <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="text-xs text-slate-400">
              <span className="font-medium text-white">
                {mode === 'trends' ? 'Live Trend Brief' : 'Production Script & Thumbnail Concept'}
              </span>
              <span aria-hidden="true"> · </span>
              <span>{language}</span>
              {isStreaming && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="text-violet-300">Streaming...</span>
                </>
              )}
            </div>
            <CopyButton text={output} label="Copy Full Output" compact />
          </div>

          <div className="markdown-body">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{output}</ReactMarkdown>
          </div>

          {sources.length > 0 && (
            <div className="pt-4 border-t border-white/10 space-y-2.5">
              <p className="text-xs font-medium text-slate-300">Grounded Web Sources</p>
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
        <div className="glass-panel-subtle rounded-3xl p-8 text-center space-y-2">
          <div className="mx-auto w-11 h-11 rounded-2xl bg-violet-500/15 border border-violet-400/25 flex items-center justify-center text-violet-300">
            {mode === 'trends' ? <TrendingUp className="w-5 h-5" /> : <Clapperboard className="w-5 h-5" />}
          </div>
          <h2 className="text-base font-semibold text-white">
            {mode === 'trends'
              ? 'Research real-time YouTube trends'
              : 'Draft your script and thumbnail hook'}
          </h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            {mode === 'trends'
              ? 'Powered by Gemini with Google Search grounding to surface what viewers are actively searching right now.'
              : 'Get a complete retention opening, spoken script beats, and thumbnail overlay direction in seconds.'}
          </p>
        </div>
      )}
    </div>
  );
};
