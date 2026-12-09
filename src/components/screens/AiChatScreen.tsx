import React, { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  ExternalLink,
  ImagePlus,
  MessageSquarePlus,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { generateSpeechAudio, streamChatReply } from '../../services/geminiService';
import { saveHistoryItem } from '../../services/historyService';
import { buildLiveWsUrl, Pcm24kPlayer, startMicPcmStream } from '../../services/liveAudio';
import { TTS_VOICES, type ChatMessage, type UserAccount } from '../../types';
import { prepareMediaForSeo } from '../../utils/mediaProcessor';
import { CopyButton } from '../CopyButton';

interface AiChatScreenProps {
  user: UserAccount;
  onHistorySaved: () => void;
}

const STARTER_PROMPTS = [
  'Brainstorm 5 viral YouTube video ideas with high-CTR titles',
  'Write a punchy 20-second retention hook for a new upload',
  'Help me plan a Shorts + long-form content strategy this week',
];

export const AiChatScreen: React.FC<AiChatScreenProps> = ({ user, onHistorySaved }) => {
  const creatorName = user.fullName?.trim() || 'Aman Kamboj';
  const [sessionId, setSessionId] = useState(() => `chat_${Date.now()}`);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [useSearch, setUseSearch] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Attachment state
  const [attachment, setAttachment] = useState<{
    base64Data: string;
    mimeType: string;
    previewUrl: string;
    label: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Read-aloud TTS state
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsUrlRef = useRef<string | null>(null);

  // Dictation (gemini-3.5-transcribe-live)
  const [dictating, setDictating] = useState(false);
  const [interimDictation, setInterimDictation] = useState('');
  const dictWsRef = useRef<WebSocket | null>(null);
  const dictStopMicRef = useRef<(() => void) | null>(null);

  // Gemini Live Voice Call Overlay (gemini-4-live)
  const [liveOpen, setLiveOpen] = useState(false);
  const [liveStatus, setLiveStatus] = useState<'connecting' | 'listening' | 'speaking' | 'error'>('connecting');
  const [liveVoice, setLiveVoice] = useState<string>('Zephyr');
  const [liveMuted, setLiveMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [liveUserLine, setLiveUserLine] = useState('');
  const [liveModelLine, setLiveModelLine] = useState('');
  const [liveError, setLiveError] = useState<string | null>(null);

  const liveWsRef = useRef<WebSocket | null>(null);
  const liveStopMicRef = useRef<(() => void) | null>(null);
  const livePlayerRef = useRef<Pcm24kPlayer | null>(null);
  const liveMutedRef = useRef(false);
  const liveTurnsRef = useRef<Array<{ role: 'user' | 'model'; text: string }>>([]);
  const liveUserAccRef = useRef('');
  const liveModelAccRef = useRef('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  useEffect(() => {
    liveMutedRef.current = liveMuted;
  }, [liveMuted]);

  const stopTtsPlayback = () => {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }
    if (ttsUrlRef.current) {
      URL.revokeObjectURL(ttsUrlRef.current);
      ttsUrlRef.current = null;
    }
    setSpeakingMsgId(null);
  };

  const stopDictation = () => {
    dictStopMicRef.current?.();
    dictStopMicRef.current = null;
    if (dictWsRef.current) {
      try {
        dictWsRef.current.close();
      } catch {
        // Ignore
      }
      dictWsRef.current = null;
    }
    setDictating(false);
    setInterimDictation('');
  };

  const closeLiveSession = async (saveTranscript = true) => {
    liveStopMicRef.current?.();
    liveStopMicRef.current = null;
    if (liveWsRef.current) {
      try {
        liveWsRef.current.close();
      } catch {
        // Ignore
      }
      liveWsRef.current = null;
    }
    livePlayerRef.current?.close();
    livePlayerRef.current = null;

    if (liveUserAccRef.current.trim()) {
      liveTurnsRef.current.push({ role: 'user', text: liveUserAccRef.current.trim() });
    }
    if (liveModelAccRef.current.trim()) {
      liveTurnsRef.current.push({ role: 'model', text: liveModelAccRef.current.trim() });
    }

    const turns = [...liveTurnsRef.current];
    liveTurnsRef.current = [];
    liveUserAccRef.current = '';
    liveModelAccRef.current = '';

    setLiveOpen(false);
    setMicLevel(0);
    setLiveUserLine('');
    setLiveModelLine('');
    setLiveError(null);

    if (saveTranscript && turns.length > 0) {
      const baseTs = Date.now();
      const voiceMessages: ChatMessage[] = turns.map((t, i) => ({
        id: `live_${baseTs}_${i}`,
        role: t.role,
        text: t.text,
        timestamp: baseTs + i,
      }));
      const merged = [...messages, ...voiceMessages];
      setMessages(merged);
      try {
        await saveHistoryItem({
          id: sessionId,
          userId: user.id,
          type: 'chat',
          title: merged[0]?.text.slice(0, 70) || 'Gemini Live Voice Chat',
          subtitle: `${merged.length} messages · Live Voice`,
          language: 'English',
          createdAt: Date.now(),
          chatMessages: merged,
        });
        onHistorySaved();
      } catch {
        // Ignore history save failure on close
      }
    }
  };

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopTtsPlayback();
      stopDictation();
      void closeLiveSession(false);
      if (attachment?.previewUrl) {
        URL.revokeObjectURL(attachment.previewUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleNewChat = () => {
    abortRef.current?.abort();
    stopTtsPlayback();
    stopDictation();
    setIsStreaming(false);
    setMessages([]);
    setDraft('');
    setError(null);
    if (attachment?.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
    setAttachment(null);
    setSessionId(`chat_${Date.now()}`);
  };

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setError(null);
      const prepared = await prepareMediaForSeo(file);
      if (attachment?.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
      setAttachment({
        base64Data: prepared.base64Data,
        mimeType: prepared.mimeType,
        previewUrl: prepared.previewUrl,
        label: file.name,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach this file.');
    }
  };

  const toggleDictation = async () => {
    if (dictating) {
      stopDictation();
      return;
    }

    setError(null);
    setDictating(true);
    setInterimDictation('');

    try {
      const ws = new WebSocket(buildLiveWsUrl({ mode: 'transcribe' }));
      dictWsRef.current = ws;

      ws.onmessage = (evt) => {
        const msg = JSON.parse(evt.data) as {
          ready?: boolean;
          interimTranscript?: string;
          transcript?: string;
          error?: string;
        };
        if (msg.error) {
          setError(msg.error);
          stopDictation();
          return;
        }
        if (typeof msg.interimTranscript === 'string') {
          setInterimDictation(msg.interimTranscript);
        }
        if (typeof msg.transcript === 'string' && msg.transcript.trim()) {
          setInterimDictation('');
          setDraft((prev) => (prev ? `${prev.trimEnd()} ${msg.transcript!.trim()}` : msg.transcript!.trim()));
        }
      };

      ws.onerror = () => {
        setError('Voice dictation connection failed. Please try again.');
        stopDictation();
      };

      await new Promise<void>((resolve, reject) => {
        ws.onopen = () => resolve();
        setTimeout(() => reject(new Error('Voice dictation connection timed out.')), 7000);
      });

      const stopMic = await startMicPcmStream({
        onAudioChunk: (base64Pcm) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ audio: base64Pcm }));
          }
        },
      });
      dictStopMicRef.current = stopMic;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start voice dictation.');
      stopDictation();
    }
  };

  const startLiveVoiceSession = async (voiceOverride?: string) => {
    const chosenVoice = voiceOverride || liveVoice;
    if (liveOpen) {
      await closeLiveSession(false);
    }

    setLiveOpen(true);
    setLiveStatus('connecting');
    setLiveError(null);
    setLiveMuted(false);
    liveMutedRef.current = false;
    setLiveUserLine('');
    setLiveModelLine('');
    liveTurnsRef.current = [];
    liveUserAccRef.current = '';
    liveModelAccRef.current = '';

    const player = new Pcm24kPlayer((speaking) => {
      setLiveStatus((prev) => (prev === 'error' ? 'error' : speaking ? 'speaking' : 'listening'));
    });
    livePlayerRef.current = player;

    try {
      const ws = new WebSocket(
        buildLiveWsUrl({
          mode: 'voice',
          voice: chosenVoice,
          name: creatorName,
        })
      );
      liveWsRef.current = ws;

      ws.onmessage = (evt) => {
        const msg = JSON.parse(evt.data) as {
          ready?: boolean;
          audio?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          text?: string;
          interrupted?: boolean;
          turnComplete?: boolean;
          error?: string;
        };

        if (msg.error) {
          setLiveError(msg.error);
          setLiveStatus('error');
          return;
        }
        if (msg.ready) {
          setLiveStatus('listening');
        }
        if (msg.interrupted) {
          player.interrupt();
          if (liveModelAccRef.current.trim()) {
            liveTurnsRef.current.push({ role: 'model', text: liveModelAccRef.current.trim() });
            liveModelAccRef.current = '';
          }
          setLiveStatus('listening');
        }
        if (msg.inputTranscript) {
          if (liveModelAccRef.current.trim()) {
            liveTurnsRef.current.push({ role: 'model', text: liveModelAccRef.current.trim() });
            liveModelAccRef.current = '';
            setLiveModelLine('');
          }
          liveUserAccRef.current += msg.inputTranscript;
          setLiveUserLine(liveUserAccRef.current);
        }
        if (msg.outputTranscript) {
          if (liveUserAccRef.current.trim()) {
            liveTurnsRef.current.push({ role: 'user', text: liveUserAccRef.current.trim() });
            liveUserAccRef.current = '';
          }
          liveModelAccRef.current += msg.outputTranscript;
          setLiveModelLine(liveModelAccRef.current);
        }
        if (msg.audio) {
          player.enqueueBase64Pcm(msg.audio);
        }
        if (msg.turnComplete) {
          if (liveUserAccRef.current.trim()) {
            liveTurnsRef.current.push({ role: 'user', text: liveUserAccRef.current.trim() });
            liveUserAccRef.current = '';
          }
          if (liveModelAccRef.current.trim()) {
            liveTurnsRef.current.push({ role: 'model', text: liveModelAccRef.current.trim() });
            liveModelAccRef.current = '';
          }
        }
      };

      ws.onerror = () => {
        setLiveError('Live voice connection interrupted. Please tap Retry.');
        setLiveStatus('error');
      };

      await new Promise<void>((resolve, reject) => {
        ws.onopen = () => resolve();
        setTimeout(() => reject(new Error('Live voice server took too long to respond.')), 8000);
      });

      const stopMic = await startMicPcmStream({
        onAudioChunk: (base64Pcm, level) => {
          setMicLevel(liveMutedRef.current ? 0 : level);
          if (!liveMutedRef.current && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ audio: base64Pcm }));
          }
        },
      });
      liveStopMicRef.current = stopMic;
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'Unable to start microphone for Live Voice.');
      setLiveStatus('error');
    }
  };

  const handleSpeakMessage = async (msg: ChatMessage) => {
    if (speakingMsgId === msg.id) {
      stopTtsPlayback();
      return;
    }
    stopTtsPlayback();
    setTtsLoadingId(msg.id);
    try {
      const plain = msg.text.replace(/[#*_`>~]/g, '').slice(0, 1500);
      const res = await generateSpeechAudio({
        text: plain,
        voiceName: 'Zephyr',
        language: 'English',
        style: 'Natural, conversational Gemini voice assistant',
      });

      const binary = atob(res.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: res.mimeType || 'audio/wav' }));
      ttsUrlRef.current = url;
      const audio = new Audio(url);
      ttsAudioRef.current = audio;
      setSpeakingMsgId(msg.id);
      audio.onended = () => stopTtsPlayback();
      audio.onerror = () => stopTtsPlayback();
      await audio.play();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read this response aloud.');
    } finally {
      setTtsLoadingId(null);
    }
  };

  const sendMessage = async (textOverride?: string) => {
    if (dictating) stopDictation();
    const content = (textOverride ?? draft).trim();
    const currentAttachment = attachment;
    if ((!content && !currentAttachment) || isStreaming) return;

    setError(null);
    setDraft('');
    setAttachment(null);

    const userTextDisplay = currentAttachment
      ? `${content || 'Analyze this attached media'}${content ? '\n' : ''}[Attached: ${currentAttachment.label}]`
      : content;

    const userMsg: ChatMessage = {
      id: `m_u_${Date.now()}`,
      role: 'user',
      text: userTextDisplay,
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
        language: 'English',
        useSearch,
        userName: creatorName,
        attachment: currentAttachment
          ? { base64Data: currentAttachment.base64Data, mimeType: currentAttachment.mimeType }
          : undefined,
        signal: controller.signal,
        onChunk: (accumulated) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === modelMsgId ? { ...m, text: accumulated } : m))
          );
        },
      });

      if (currentAttachment?.previewUrl) {
        URL.revokeObjectURL(currentAttachment.previewUrl);
      }

      const completedMessages = nextMessages.map((m) =>
        m.id === modelMsgId ? { ...m, text: fullReply, sources } : m
      );
      setMessages(completedMessages);

      await saveHistoryItem({
        id: sessionId,
        userId: user.id,
        type: 'chat',
        title: completedMessages[0]?.text.slice(0, 70) || 'Gemini Assistant Chat',
        subtitle: `${completedMessages.length} messages`,
        language: 'English',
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
            Gemini Assistant
          </h1>
          <p className="text-sm text-slate-300 mt-0.5">
            Fast chat, live voice conversation, mic dictation, and image analysis in English.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void startLiveVoiceSession()}
            className="min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-sky-500 via-violet-600 to-rose-500 hover:brightness-110 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-lg shadow-violet-900/40 whitespace-nowrap transition-all"
          >
            <AudioWaveform className="w-4 h-4" />
            <span>Live Voice</span>
          </button>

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

      {/* Main Gemini Chat Panel */}
      <div className="glass-panel rounded-3xl flex-1 min-h-0 flex flex-col overflow-hidden relative">
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-8 space-y-5">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-sky-500/25 via-violet-500/25 to-rose-500/25 border border-violet-400/30 flex items-center justify-center text-sky-300">
                <Sparkles className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-lg">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                  Hello, {creatorName}
                </h2>
                <p className="text-sm text-slate-400">
                  Type a question, attach a thumbnail or photo, tap the mic to dictate, or launch Live Voice to talk naturally with Gemini in real time.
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
                    <button
                      type="button"
                      onClick={() => void handleSpeakMessage(msg)}
                      disabled={ttsLoadingId === msg.id}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-[11px] font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      {speakingMsgId === msg.id ? (
                        <>
                          <Square className="w-3 h-3 text-rose-300 fill-rose-300" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5 text-sky-300" />
                          <span>{ttsLoadingId === msg.id ? 'Loading...' : 'Listen'}</span>
                        </>
                      )}
                    </button>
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
                if (lastUser) void sendMessage(lastUser.text);
              }}
              className="text-xs font-medium text-white inline-flex items-center gap-1 shrink-0 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        )}

        {(attachment || interimDictation) && (
          <div className="px-4 py-2 border-t border-white/10 bg-black/30 flex flex-wrap items-center gap-3">
            {attachment && (
              <div className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] border border-white/15 px-2.5 py-1.5">
                <img
                  src={attachment.previewUrl}
                  alt={attachment.label}
                  className="w-8 h-8 rounded-lg object-cover"
                />
                <span className="text-xs text-slate-200 max-w-[160px] truncate">{attachment.label}</span>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(attachment.previewUrl);
                    setAttachment(null);
                  }}
                  aria-label="Remove attachment"
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {interimDictation && (
              <p className="text-xs text-sky-300 italic truncate">Listening: {interimDictation}</p>
            )}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="p-3 sm:p-4 border-t border-white/10 bg-black/20 flex items-end gap-2"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={(e) => void handleAttachFile(e)}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Attach photo or video"
            title="Attach photo or video"
            className="min-h-[46px] min-w-[44px] rounded-2xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center shrink-0 transition-colors"
          >
            <ImagePlus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void toggleDictation()}
            aria-label={dictating ? 'Stop voice dictation' : 'Voice dictation'}
            title={dictating ? 'Stop voice dictation' : 'Speak to type'}
            className={`min-h-[46px] min-w-[44px] rounded-2xl border inline-flex items-center justify-center shrink-0 transition-all ${
              dictating
                ? 'bg-rose-500/30 border-rose-400/60 text-rose-100 animate-pulse'
                : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            {dictating ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <textarea
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            placeholder={`Ask Gemini anything, ${creatorName.split(' ')[0]}...`}
            className="glass-input flex-1 min-h-[46px] max-h-32 rounded-2xl px-4 py-3 text-sm text-white placeholder:text-slate-500 resize-none"
          />

          <button
            type="submit"
            disabled={(!draft.trim() && !attachment) || isStreaming}
            aria-label="Send message"
            className="min-h-[46px] min-w-[46px] px-4 rounded-2xl bg-gradient-to-r from-violet-600 to-rose-500 hover:brightness-110 text-white inline-flex items-center justify-center gap-2 font-medium text-sm transition-all disabled:opacity-40 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>

      {/* Gemini Live Full Voice Call Overlay */}
      {liveOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#050714]/90 backdrop-blur-xl"
          role="dialog"
          aria-modal="true"
          aria-label="Gemini Live Voice Conversation"
        >
          <div className="glass-panel rounded-3xl w-full max-w-lg p-6 sm:p-8 flex flex-col items-center text-center space-y-6">
            <div className="w-full flex items-center justify-between gap-3">
              <div className="text-left">
                <p className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                  Gemini Live
                </p>
                <p className="text-sm text-slate-300">Speaking with {creatorName}</p>
              </div>

              <select
                aria-label="Live assistant voice"
                value={liveVoice}
                onChange={(e) => {
                  const next = e.target.value;
                  setLiveVoice(next);
                  void startLiveVoiceSession(next);
                }}
                className="glass-input min-h-[38px] rounded-xl px-3 text-xs text-white bg-[#0b0e20]"
              >
                {TTS_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    Voice: {v.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Animated Gemini Voice Orb */}
            <div className="relative py-6 flex items-center justify-center">
              <div
                aria-hidden="true"
                className="w-44 h-44 rounded-full bg-gradient-to-tr from-sky-500/35 via-violet-500/40 to-rose-500/35 blur-xl transition-transform duration-150"
                style={{
                  transform: `scale(${
                    liveStatus === 'speaking' ? 1.18 : 1 + micLevel * 0.35
                  })`,
                }}
              />
              <div
                className={`absolute w-32 h-32 rounded-full bg-gradient-to-br from-sky-400 via-violet-600 to-rose-500 flex items-center justify-center shadow-2xl shadow-violet-900/60 transition-transform duration-150 ${
                  liveStatus === 'connecting' ? 'animate-pulse' : ''
                }`}
                style={{
                  transform: `scale(${
                    liveStatus === 'speaking' ? 1.08 : 1 + micLevel * 0.2
                  })`,
                }}
              >
                <AudioWaveform className="w-11 h-11 text-white" />
              </div>
            </div>

            <div className="space-y-2 w-full">
              <p className="text-sm font-semibold text-white">
                {liveStatus === 'connecting' && 'Connecting to Gemini Live...'}
                {liveStatus === 'listening' &&
                  (liveMuted ? 'Microphone muted' : 'Listening — speak naturally')}
                {liveStatus === 'speaking' && 'Gemini is speaking... (speak anytime to interrupt)'}
                {liveStatus === 'error' && 'Connection issue'}
              </p>

              {(liveUserLine || liveModelLine) && (
                <div className="glass-panel-subtle rounded-2xl p-4 text-left space-y-2 max-h-40 overflow-y-auto">
                  {liveUserLine && (
                    <p className="text-xs text-slate-300">
                      <span className="font-semibold text-white">You: </span>
                      {liveUserLine}
                    </p>
                  )}
                  {liveModelLine && (
                    <p className="text-xs text-sky-200">
                      <span className="font-semibold text-sky-300">Gemini: </span>
                      {liveModelLine}
                    </p>
                  )}
                </div>
              )}

              {liveError && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-4 py-2.5 text-xs text-rose-200">
                  {liveError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-center gap-4 w-full pt-2">
              <button
                type="button"
                onClick={() => setLiveMuted((prev) => !prev)}
                className={`min-h-[48px] px-5 rounded-2xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                  liveMuted
                    ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                    : 'bg-white/[0.07] hover:bg-white/[0.14] border-white/15 text-white'
                }`}
              >
                {liveMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{liveMuted ? 'Unmute' : 'Mute'}</span>
              </button>

              {liveStatus === 'error' && (
                <button
                  type="button"
                  onClick={() => void startLiveVoiceSession()}
                  className="min-h-[48px] px-5 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Retry</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void closeLiveSession(true)}
                className="min-h-[48px] px-6 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-lg shadow-rose-950/50"
              >
                <PhoneOff className="w-4 h-4" />
                <span>End &amp; Save</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
