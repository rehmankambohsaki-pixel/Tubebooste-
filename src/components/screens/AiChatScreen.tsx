import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, MessageSquarePlus, RotateCcw, Search, Send, Sparkles } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { streamChatReply } from '../../services/geminiService';
import { saveHistoryItem } from '../../services/historyService';
import type { ChatMessage, UserAccount } from '../../types';
import { CopyButton } from '../CopyButton';

interface AiChatScreenProps {
  user: UserAccount;
  onHistorySaved: () => void;
}

const STARTER_PROMPTS = [
  'Give me 5 viral video ideas for a tech review channel this month',
  'Write a 30-second high-retention YouTube intro hook for a coding tutorial',
  'How should I structure my YouTube Shorts to convert viewers into long-form subscribers?',
];

export const AiChatScreen: React.FC<AiChatScreenProps> = ({ user, onHistorySaved }) => {
  const [sessionId, setSessionId] = useState(() => `chat_${Date.now()}`);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [useSearch, setUseSearch] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  const handleNewChat = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setMessages([]);
    setDraft('');
    setError(null);
    setSessionId(`chat_${Date.now()}`);
  };

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? draft).trim();
    if (!content || isStreaming) return;

    setError(null);
    setDraft('');

    const userMsg: ChatMessage = {
      id: `m_u_${Date.now()}`,
      role: 'user',
      text: content,
      timestamp: Date.now(),
    };
    const modelMsgId = `m_a_${Date.now() + 1}`;
    const placeholderModelMsg: ChatMessage = {
      id: modelMsgId,
      role: 'model',
      text: '',
      timestamp: Date.now(),
    };

    const historySnapshot = messages.map((m) => ({ role: m.role, text: m.text }));
    const nextMessages = [...messages, userMsg, placeholderModelMsg];
    setMessages(nextMessages);
    setIsStreaming(true);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { text: fullReply, sources } = await streamChatReply({
        history: historySnapshot,
        message: content,
        language: user.defaultLanguage || 'English',
        useSearch,
        signal: controller.signal,
        onChunk: (accumulated) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === modelMsgId ? { ...m, text: accumulated } : m))
          );
        },
      });

      const completedMessages = nextMessages.map((m) =>
        m.id === modelMsgId ? { ...m, text: fullReply, sources } : m
      );
      setMessages(completedMessages);

      await saveHistoryItem({
        id: sessionId,
        userId: user.id,
        type: 'chat',
        title: completedMessages[0]?.text.slice(0, 70) || 'Creator AI Chat',
        subtitle: `${completedMessages.length} messages`,
        language: user.defaultLanguage,
        createdAt: Date.now(),
        chatMessages: completedMessages,
      });
      onHistorySaved();
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setMessages((prev) => prev.filter((m) => m.id !== modelMsgId || m.text.length > 0));
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to receive reply. Please try sending again.'
      );
    } finally {
      setIsStreaming(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-11rem)] lg:h-[calc(100vh-6rem)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            AI Growth Chat
          </h1>
          <p className="text-sm text-slate-300 mt-0.5">
            Brainstorm video ideas, hooks, scripts, and YouTube strategy—or ask anything.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
            <span>Web Search</span>
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-white inline-flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <MessageSquarePlus className="w-4 h-4 text-violet-300" />
            <span>New chat</span>
          </button>
        </div>
      </div>

      {/* Transcript Container */}
      <div className="glass-panel rounded-3xl flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-8 space-y-5">
              <div className="w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-400/25 flex items-center justify-center text-violet-300">
                <Sparkles className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h2 className="text-lg font-semibold text-white">Your YouTube Strategist</h2>
                <p className="text-sm text-slate-400">
                  Ask for CTR title angles, retention script outlines, audience research, or toggle Web Search for live facts.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-3xl w-full pt-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="glass-panel-subtle rounded-2xl p-4 text-left text-xs text-slate-200 hover:border-violet-400/40 hover:bg-white/[0.06] transition-all leading-relaxed"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[90%] sm:max-w-[80%] rounded-2xl px-4 py-3.5 ${
                    msg.role === 'user'
                      ? 'bg-gradient-to-r from-violet-600/80 to-rose-500/75 text-white shadow-md'
                      : 'glass-panel-subtle text-slate-100'
                  }`}
                >
                  {msg.role === 'model' && !msg.text && isStreaming ? (
                    <div className="space-y-2 w-48 sm:w-72 py-1">
                      <div className="h-3.5 w-full rounded skeleton-shimmer" />
                      <div className="h-3.5 w-4/5 rounded skeleton-shimmer" />
                      <div className="h-3.5 w-3/5 rounded skeleton-shimmer" />
                    </div>
                  ) : msg.role === 'model' ? (
                    <div className="markdown-body">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.text}</ReactMarkdown>
                    </div>
                  ) : (
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                  )}

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-wrap gap-1.5">
                      {msg.sources.map((src) => (
                        <a
                          key={src.uri}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-violet-200 max-w-[210px] truncate"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{src.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                {msg.role === 'model' && msg.text && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <CopyButton text={msg.text} label="Copy" compact />
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {error && (
          <div className="mx-4 mb-3 rounded-xl bg-rose-500/15 border border-rose-400/35 px-4 py-2.5 flex items-center justify-between gap-3">
            <p className="text-xs text-rose-200">{error}</p>
            <button
              type="button"
              onClick={() => {
                const lastUser = [...messages].reverse().find((m) => m.role === 'user');
                if (lastUser) sendMessage(lastUser.text);
              }}
              className="text-xs font-medium text-white inline-flex items-center gap-1 shrink-0 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="p-3 sm:p-4 border-t border-white/10 bg-black/20 flex items-end gap-3"
        >
          <textarea
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder="Ask TubeBoost AI about titles, hooks, SEO, or any topic..."
            className="glass-input flex-1 min-h-[46px] max-h-32 rounded-2xl px-4 py-3 text-sm text-white placeholder:text-slate-500 resize-none"
          />
          <button
            type="submit"
            disabled={!draft.trim() || isStreaming}
            aria-label="Send message"
            className="min-h-[46px] min-w-[46px] px-4 rounded-2xl bg-gradient-to-r from-violet-600 to-rose-500 hover:brightness-110 text-white inline-flex items-center justify-center gap-2 font-medium text-sm transition-all disabled:opacity-40 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
};
