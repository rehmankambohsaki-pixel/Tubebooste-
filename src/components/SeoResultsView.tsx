import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { SeoSections } from '../types';
import { CopyButton } from './CopyButton';

interface SeoResultsViewProps {
  result: SeoSections | null;
  isStreaming: boolean;
  onRegenerate?: () => void;
  language?: string;
}

export const SeoResultsView: React.FC<SeoResultsViewProps> = ({
  result,
  isStreaming,
  onRegenerate,
  language,
}) => {
  const hasAnyContent =
    !!result &&
    (result.titles.length > 0 ||
      result.description.length > 0 ||
      result.hashtags.length > 0 ||
      result.keywords.length > 0);

  if (isStreaming && !hasAnyContent) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5" aria-busy="true" aria-label="Generating SEO package">
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="h-5 w-40 rounded-lg skeleton-shimmer" />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-11 w-full rounded-xl skeleton-shimmer" />
          ))}
        </div>
        <div className="glass-panel rounded-2xl p-6 space-y-3">
          <div className="h-5 w-44 rounded-lg skeleton-shimmer" />
          <div className="h-4 w-full rounded-lg skeleton-shimmer" />
          <div className="h-4 w-11/12 rounded-lg skeleton-shimmer" />
          <div className="h-4 w-4/5 rounded-lg skeleton-shimmer" />
          <div className="h-4 w-full rounded-lg skeleton-shimmer" />
          <div className="h-4 w-3/4 rounded-lg skeleton-shimmer" />
        </div>
        <div className="glass-panel rounded-2xl p-6 space-y-3">
          <div className="h-5 w-36 rounded-lg skeleton-shimmer" />
          <div className="h-24 w-full rounded-xl skeleton-shimmer" />
        </div>
        <div className="glass-panel rounded-2xl p-6 space-y-3">
          <div className="h-5 w-40 rounded-lg skeleton-shimmer" />
          <div className="h-24 w-full rounded-xl skeleton-shimmer" />
        </div>
      </div>
    );
  }

  if (!result || !hasAnyContent) return null;

  const allTitlesText = result.titles.map((t, idx) => `${idx + 1}. ${t}`).join('\n');
  const allHashtagsText = result.hashtags.join(' ');
  const allKeywordsText = result.keywords.join(', ');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="font-medium text-slate-200">Generated SEO Package</span>
          {language && (
            <>
              <span aria-hidden="true">·</span>
              <span>{language}</span>
            </>
          )}
          {isStreaming && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-violet-300">Streaming live...</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <CopyButton
            text={[
              'TITLES:\n' + allTitlesText,
              'DESCRIPTION:\n' + result.description,
              'HASHTAGS:\n' + allHashtagsText,
              'KEYWORDS:\n' + allKeywordsText,
            ].join('\n\n')}
            label="Copy Full Package"
          />
          {onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              disabled={isStreaming}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/30 text-violet-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isStreaming ? 'animate-spin' : ''}`} />
              <span>Regenerate</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 5 SEO-Optimized Titles */}
        <section className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-semibold text-white">SEO Video Titles</h3>
              <p className="text-xs text-slate-400 font-mono mt-0.5">{result.titles.length} variations</p>
            </div>
            <CopyButton text={allTitlesText} label="Copy All" compact />
          </div>

          <div className="space-y-2.5 flex-1">
            {result.titles.length > 0 ? (
              result.titles.map((title, idx) => (
                <div
                  key={`${idx}-${title.slice(0, 12)}`}
                  className="glass-panel-subtle rounded-xl px-3.5 py-3 flex items-start justify-between gap-3 group hover:border-violet-400/30 transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="font-mono text-xs text-violet-300 pt-0.5 shrink-0">
                      0{idx + 1}.
                    </span>
                    <p className="text-sm text-slate-100 leading-snug break-words">{title}</p>
                  </div>
                  <CopyButton text={title} label="Copy" compact />
                </div>
              ))
            ) : (
              <div className="space-y-2.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-10 rounded-xl skeleton-shimmer" />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Full Description */}
        <section className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-semibold text-white">Video Description</h3>
              <p className="text-xs text-slate-400 font-mono mt-0.5">
                {result.description.length} characters
              </p>
            </div>
            <CopyButton text={result.description} label="Copy" compact />
          </div>

          {result.description ? (
            <div className="glass-panel-subtle rounded-xl p-4 text-sm text-slate-200 leading-relaxed whitespace-pre-wrap flex-1 max-h-[360px] overflow-y-auto">
              {result.description}
            </div>
          ) : (
            <div className="space-y-2.5 flex-1">
              <div className="h-4 w-full rounded skeleton-shimmer" />
              <div className="h-4 w-5/6 rounded skeleton-shimmer" />
              <div className="h-4 w-11/12 rounded skeleton-shimmer" />
              <div className="h-4 w-2/3 rounded skeleton-shimmer" />
            </div>
          )}
        </section>

        {/* 20-30 Hashtags */}
        <section className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-semibold text-white">Discovery Hashtags</h3>
              <p className="text-xs text-slate-400 font-mono mt-0.5">{result.hashtags.length} hashtags</p>
            </div>
            <CopyButton text={allHashtagsText} label="Copy All" compact />
          </div>

          {result.hashtags.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {result.hashtags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(tag)}
                  title="Click to copy hashtag"
                  className="px-3 py-1.5 rounded-lg bg-violet-500/10 hover:bg-violet-500/25 border border-violet-400/20 text-xs text-violet-200 transition-colors active:scale-95"
                >
                  {tag}
                </button>
              ))}
            </div>
          ) : (
            <div className="h-24 rounded-xl skeleton-shimmer" />
          )}
        </section>

        {/* Keywords / Tags */}
        <section className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-semibold text-white">YouTube Search Tags</h3>
              <p className="text-xs text-slate-400 font-mono mt-0.5">{result.keywords.length} keywords</p>
            </div>
            <CopyButton text={allKeywordsText} label="Copy CSV" compact />
          </div>

          {result.keywords.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {result.keywords.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(kw)}
                  title="Click to copy keyword"
                  className="px-3 py-1.5 rounded-lg bg-white/[0.045] hover:bg-white/[0.11] border border-white/10 text-xs text-slate-200 transition-colors active:scale-95"
                >
                  {kw}
                </button>
              ))}
            </div>
          ) : (
            <div className="h-24 rounded-xl skeleton-shimmer" />
          )}
        </section>
      </div>
    </div>
  );
};
