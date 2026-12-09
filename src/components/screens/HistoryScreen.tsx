import React, { useMemo, useState } from 'react';
import {
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileVideo,
  MessageSquare,
  Mic,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  Volume2,
  X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { semanticSearchHistory } from '../../services/geminiService';
import type { HistoryItem, HistoryType } from '../../types';
import { CopyButton } from '../CopyButton';
import { SeoResultsView } from '../SeoResultsView';

interface HistoryScreenProps {
  items: HistoryItem[];
  loading: boolean;
  onDeleteOne: (id: string) => Promise<void>;
  onClearAll: () => Promise<void>;
}

const FILTER_OPTIONS: Array<{ id: 'all' | HistoryType; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'seo', label: 'SEO' },
  { id: 'media', label: 'Media SEO' },
  { id: 'studio', label: 'Trends & Script' },
  { id: 'chat', label: 'Chat' },
  { id: 'audio', label: 'Audio' },
  { id: 'transcript', label: 'Transcripts' },
];

const TYPE_META: Record<HistoryType, { label: string; Icon: React.ComponentType<{ className?: string }> }> = {
  seo: { label: 'SEO Pack', Icon: Sparkles },
  media: { label: 'Media SEO', Icon: FileVideo },
  studio: { label: 'Trends & Script', Icon: TrendingUp },
  chat: { label: 'Gemini Chat', Icon: MessageSquare },
  audio: { label: 'Audio', Icon: Volume2 },
  transcript: { label: 'Transcript', Icon: Mic },
  image: { label: 'Saved Visual', Icon: Sparkles },
};

function formatDateTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

function getCopyTextForItem(item: HistoryItem): string {
  if (item.seo) {
    return [
      item.seo.titles.map((t, i) => `${i + 1}. ${t}`).join('\n'),
      item.seo.description,
      item.seo.hashtags.join(' '),
      item.seo.keywords.join(', '),
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  if (item.studioMarkdown) {
    return item.studioMarkdown;
  }
  if (item.transcriptText) {
    return item.transcriptText;
  }
  if (item.chatMessages) {
    return item.chatMessages
      .map((m) => `${m.role === 'user' ? 'You' : 'Gemini'}:\n${m.text}`)
      .join('\n\n---\n\n');
  }
  if (item.audioText) {
    return item.audioText;
  }
  return item.title;
}

function getSearchableSummary(item: HistoryItem): string {
  return [
    item.title,
    item.subtitle,
    item.seo?.description?.slice(0, 220),
    item.studioMarkdown?.slice(0, 220),
    item.transcriptText?.slice(0, 220),
    item.audioText?.slice(0, 220),
  ]
    .filter(Boolean)
    .join(' — ')
    .slice(0, 600);
}

export const HistoryScreen: React.FC<HistoryScreenProps> = ({
  items,
  loading,
  onDeleteOne,
  onClearAll,
}) => {
  const [filter, setFilter] = useState<'all' | HistoryType>('all');
  const [search, setSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState<HistoryItem | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const [semanticRanking, setSemanticRanking] = useState<Record<string, number> | null>(null);
  const [semanticSearching, setSemanticSearching] = useState(false);
  const [semanticError, setSemanticError] = useState<string | null>(null);

  const runSmartSearch = async () => {
    const q = search.trim();
    if (!q || items.length === 0) {
      setSemanticRanking(null);
      return;
    }

    setSemanticSearching(true);
    setSemanticError(null);
    try {
      const candidates = items
        .filter((i) => i.type !== 'image' && (filter === 'all' || i.type === filter))
        .slice(0, 60)
        .map((i) => ({ id: i.id, text: getSearchableSummary(i) }));

      const res = await semanticSearchHistory({ query: q, candidates });
      const scores: Record<string, number> = {};
      for (const r of res.rankedIds) {
        scores[r.id] = r.score;
      }
      setSemanticRanking(scores);
    } catch (err) {
      setSemanticError(err instanceof Error ? err.message : 'Smart search failed.');
    } finally {
      setSemanticSearching(false);
    }
  };

  const filteredItems = useMemo(() => {
    const base = items.filter((item) => {
      if (item.type === 'image') return false;
      if (filter !== 'all' && item.type !== filter) return false;
      return true;
    });

    if (semanticRanking && search.trim()) {
      return [...base]
        .filter((item) => (semanticRanking[item.id] ?? 0) >= 0.25)
        .sort((a, b) => (semanticRanking[b.id] ?? 0) - (semanticRanking[a.id] ?? 0));
    }

    const q = search.trim().toLowerCase();
    if (!q) return base;

    return base.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        (item.language ?? '').toLowerCase().includes(q) ||
        getCopyTextForItem(item).toLowerCase().includes(q)
    );
  }, [items, filter, search, semanticRanking]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            History Dashboard
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            Cloud-synced SEO packs, media analyses, scripts, Gemini chats, voiceovers, and transcripts.
          </p>
        </div>

        {items.length > 0 && (
          <div className="shrink-0">
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onClearAll();
                    setConfirmClear(false);
                    setSelectedItem(null);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
                >
                  Confirm Delete All
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-white/10 text-slate-200 text-xs"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Filters & Search */}
      <div className="glass-panel rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setFilter(opt.id);
                setSemanticRanking(null);
              }}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                filter === opt.id
                  ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white'
                  : 'bg-white/[0.04] hover:bg-white/[0.09] text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 lg:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                if (!e.target.value.trim()) setSemanticRanking(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && search.trim()) {
                  void runSmartSearch();
                }
              }}
              placeholder="Search or describe by meaning..."
              className="glass-input w-full min-h-[40px] rounded-xl pl-10 pr-3.5 text-xs text-white placeholder:text-slate-500"
            />
          </div>

          <button
            type="button"
            onClick={() => void runSmartSearch()}
            disabled={!search.trim() || semanticSearching || items.length === 0}
            title="Rank history by meaning using Gemini Embeddings"
            className="min-h-[40px] px-3.5 rounded-xl bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/40 text-xs font-medium text-violet-100 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-sky-300" />
            <span>{semanticSearching ? 'Matching...' : 'AI Match'}</span>
          </button>
        </div>
      </div>

      {semanticError && (
        <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-4 py-2.5 text-xs text-rose-200">
          {semanticError}
        </div>
      )}

      {/* Content List */}
      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="glass-panel rounded-2xl p-5 flex items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="h-4 w-56 rounded skeleton-shimmer" />
                <div className="h-3 w-80 rounded skeleton-shimmer" />
              </div>
              <div className="h-9 w-24 rounded-xl skeleton-shimmer" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="glass-panel-subtle rounded-3xl p-10 text-center space-y-2">
          <div className="mx-auto w-11 h-11 rounded-2xl bg-violet-500/15 border border-violet-400/25 flex items-center justify-center text-violet-300">
            <Clock className="w-5 h-5" />
          </div>
          <h2 className="text-base font-semibold text-white">
            {items.length === 0 ? 'No saved creations yet' : 'No matching history items'}
          </h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            {items.length === 0
              ? 'Generate SEO titles, analyze media, research trends, write scripts, talk with Gemini, or synthesize audio—everything syncs here automatically.'
              : 'Try adjusting your filter or search query.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const meta = TYPE_META[item.type] ?? TYPE_META.seo;
            const Icon = meta.Icon;
            return (
              <div
                key={item.id}
                className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-violet-400/30 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-400/25 flex items-center justify-center text-violet-300 shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-medium text-violet-300">{meta.label}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{formatDateTime(item.createdAt)}</span>
                      {item.language && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.language}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm sm:text-base font-semibold text-white truncate">
                      {item.title}
                    </h3>
                    {item.subtitle && (
                      <p className="text-xs text-slate-400 truncate">{item.subtitle}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => setSelectedItem(item)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 text-xs font-medium text-white inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View</span>
                  </button>
                  <CopyButton text={getCopyTextForItem(item)} label="Copy" compact />
                  <button
                    type="button"
                    onClick={() => onDeleteOne(item.id)}
                    aria-label="Delete item"
                    className="min-h-[38px] min-w-[38px] rounded-xl bg-rose-500/10 hover:bg-rose-500/25 border border-rose-400/25 text-rose-300 flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
        >
          <div className="glass-panel rounded-3xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-xs text-violet-300 font-medium">
                  {(TYPE_META[selectedItem.type] ?? TYPE_META.seo).label} ·{' '}
                  <span className="font-mono text-slate-400">
                    {formatDateTime(selectedItem.createdAt)}
                  </span>
                </p>
                <h2 className="text-base sm:text-lg font-semibold text-white truncate mt-0.5">
                  {selectedItem.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Close details"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-300 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
              {selectedItem.seo && (
                <SeoResultsView
                  result={selectedItem.seo}
                  isStreaming={false}
                  language={selectedItem.language}
                />
              )}

              {selectedItem.studioMarkdown && (
                <div className="markdown-body">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {selectedItem.studioMarkdown}
                  </ReactMarkdown>
                </div>
              )}

              {selectedItem.sources && selectedItem.sources.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                  {selectedItem.sources.map((src) => (
                    <a
                      key={src.uri}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/10 text-xs text-violet-200 max-w-xs truncate"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{src.title}</span>
                    </a>
                  ))}
                </div>
              )}

              {selectedItem.transcriptText && (
                <div className="glass-panel-subtle rounded-2xl p-4 text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {selectedItem.transcriptText}
                </div>
              )}

              {selectedItem.chatMessages && (
                <div className="space-y-3">
                  {selectedItem.chatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-2xl p-4 ${
                        msg.role === 'user'
                          ? 'bg-violet-600/25 border border-violet-400/30'
                          : 'glass-panel-subtle'
                      }`}
                    >
                      <p className="text-[11px] font-medium text-slate-400 mb-1.5">
                        {msg.role === 'user' ? 'You' : 'Gemini'}
                      </p>
                      <div className="markdown-body">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.text}</ReactMarkdown>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {selectedItem.type === 'audio' && (
                <div className="space-y-4">
                  {selectedItem.audioBase64 ? (
                    <>
                      <audio
                        controls
                        src={`data:${selectedItem.audioMimeType || 'audio/wav'};base64,${selectedItem.audioBase64}`}
                        className="w-full"
                      />
                      <a
                        href={`data:${selectedItem.audioMimeType || 'audio/wav'};base64,${selectedItem.audioBase64}`}
                        download={`tubeboost-${selectedItem.id}.wav`}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                      >
                        <Download className="w-4 h-4" />
                        <span>Download WAV</span>
                      </a>
                    </>
                  ) : (
                    <p className="text-xs text-slate-400">
                      Audio WAV waveform is cached only on the device where it was generated. Script text is synced below.
                    </p>
                  )}
                  {selectedItem.audioText && (
                    <div className="glass-panel-subtle rounded-2xl p-4 text-sm text-slate-200 whitespace-pre-wrap">
                      {selectedItem.audioText}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
