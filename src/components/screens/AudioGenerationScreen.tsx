import React, { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  Download,
  FileAudio,
  Globe,
  Languages,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Square,
  Upload,
  Users,
  Volume2,
} from 'lucide-react';
import { generateSpeechAudio, transcribeAudioFile } from '../../services/geminiService';
import { saveHistoryItem } from '../../services/historyService';
import { buildLiveWsUrl, Pcm24kPlayer, startMicPcmStream } from '../../services/liveAudio';
import { SUPPORTED_LANGUAGES, TTS_VOICES, type UserAccount } from '../../types';
import { CopyButton } from '../CopyButton';

interface AudioGenerationScreenProps {
  user: UserAccount;
  onHistorySaved: () => void;
}

type AudioMode = 'single' | 'dual' | 'transcribe' | 'translate';

const TONE_STYLES = [
  'Energetic YouTuber',
  'Natural Narrator',
  'Calm Documentary',
  'News Anchor',
  'Cinematic Storyteller',
] as const;

const TRANSLATE_TARGETS = [
  { code: 'es', label: 'Spanish (Español)' },
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'ur', label: 'Urdu (اردو)' },
  { code: 'ar', label: 'Arabic (العربية)' },
  { code: 'fr', label: 'French (Français)' },
  { code: 'de', label: 'German (Deutsch)' },
  { code: 'pt', label: 'Portuguese (Português)' },
  { code: 'tr', label: 'Turkish (Türkçe)' },
  { code: 'id', label: 'Indonesian (Bahasa Indonesia)' },
  { code: 'ja', label: 'Japanese (日本語)' },
  { code: 'ko', label: 'Korean (한국어)' },
  { code: 'en', label: 'English' },
] as const;

const SAMPLE_PODCAST_DIALOGUE = `Alex: Welcome back! Today we are breaking down how small YouTube channels beat the algorithm.
Sam: That's right, and the biggest shift this year is packaging the title before you even hit record.`;

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result ?? '');
      const idx = str.indexOf(',');
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error('Could not read the selected audio file.'));
    reader.readAsDataURL(file);
  });
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const AudioGenerationScreen: React.FC<AudioGenerationScreenProps> = ({
  user,
  onHistorySaved,
}) => {
  const [audioMode, setAudioMode] = useState<AudioMode>('single');
  const [text, setText] = useState('');
  const [voiceName, setVoiceName] = useState<string>('Kore');
  const [speakerOneName, setSpeakerOneName] = useState('Alex');
  const [speakerTwoName, setSpeakerTwoName] = useState('Sam');
  const [speakerTwoVoice, setSpeakerTwoVoice] = useState<string>('Puck');
  const [language, setLanguage] = useState<string>(user.defaultLanguage || 'English');
  const [style, setStyle] = useState<string>('Energetic YouTuber');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioData, setAudioData] = useState<{ base64: string; mimeType: string } | null>(null);

  // Transcription state
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [transcript, setTranscript] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Live Speech-to-Speech Translation state (gemini-4-live-translate)
  const [targetLangCode, setTargetLangCode] = useState<string>('es');
  const [translateVoice, setTranslateVoice] = useState<string>('mirror');
  const [translatingActive, setTranslatingActive] = useState(false);
  const [translatingConnecting, setTranslatingConnecting] = useState(false);
  const [sourceLines, setSourceLines] = useState('');
  const [translatedLines, setTranslatedLines] = useState('');
  const [translateLevel, setTranslateLevel] = useState(0);
  const translateWsRef = useRef<WebSocket | null>(null);
  const translateStopMicRef = useRef<(() => void) | null>(null);
  const translatePlayerRef = useRef<Pcm24kPlayer | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  const stopLiveTranslator = async (saveToHistory = false) => {
    translateStopMicRef.current?.();
    translateStopMicRef.current = null;
    if (translateWsRef.current) {
      try {
        translateWsRef.current.close();
      } catch {
        // Ignore
      }
      translateWsRef.current = null;
    }
    translatePlayerRef.current?.close();
    translatePlayerRef.current = null;
    setTranslatingActive(false);
    setTranslatingConnecting(false);
    setTranslateLevel(0);

    if (saveToHistory && (sourceLines.trim() || translatedLines.trim())) {
      const targetLabel =
        TRANSLATE_TARGETS.find((t) => t.code === targetLangCode)?.label || targetLangCode;
      try {
        await saveHistoryItem({
          id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          userId: user.id,
          type: 'transcript',
          title: `Live Translation -> ${targetLabel}`,
          subtitle: `Speech-to-Speech · ${targetLabel}`,
          language: targetLabel,
          createdAt: Date.now(),
          transcriptText: `Original:\n${sourceLines.trim()}\n\nTranslated (${targetLabel}):\n${translatedLines.trim()}`,
        });
        onHistorySaved();
      } catch {
        // Ignore
      }
    }
  };

  const startLiveTranslator = async () => {
    if (translatingActive) {
      await stopLiveTranslator(true);
      return;
    }

    setError(null);
    setTranslatingConnecting(true);
    setSourceLines('');
    setTranslatedLines('');

    const player = new Pcm24kPlayer();
    translatePlayerRef.current = player;

    try {
      const ws = new WebSocket(
        buildLiveWsUrl({
          mode: 'translate',
          target: targetLangCode,
          voice: translateVoice,
        })
      );
      translateWsRef.current = ws;

      ws.onmessage = (evt) => {
        const msg = JSON.parse(evt.data) as {
          ready?: boolean;
          audio?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          error?: string;
        };
        if (msg.error) {
          setError(msg.error);
          void stopLiveTranslator(false);
          return;
        }
        if (msg.ready) {
          setTranslatingConnecting(false);
          setTranslatingActive(true);
        }
        if (msg.inputTranscript) {
          setSourceLines((prev) => `${prev}${msg.inputTranscript}`);
        }
        if (msg.outputTranscript) {
          setTranslatedLines((prev) => `${prev}${msg.outputTranscript}`);
        }
        if (msg.audio) {
          player.enqueueBase64Pcm(msg.audio);
        }
      };

      ws.onerror = () => {
        setError('Live translation connection failed. Please retry.');
        void stopLiveTranslator(false);
      };

      await new Promise<void>((resolve, reject) => {
        ws.onopen = () => resolve();
        setTimeout(() => reject(new Error('Live translator connection timed out.')), 8000);
      });

      const stopMic = await startMicPcmStream({
        onAudioChunk: (base64Pcm, level) => {
          setTranslateLevel(level);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ audio: base64Pcm }));
          }
        },
      });
      translateStopMicRef.current = stopMic;
      setTranslatingConnecting(false);
      setTranslatingActive(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start microphone for Live Translation.');
      await stopLiveTranslator(false);
    }
  };

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      void stopLiveTranslator(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl]);

  const handleGenerate = async () => {
    const cleanText = text.trim();
    if (!cleanText) {
      setError('Please enter or paste the text you want to convert into speech.');
      return;
    }

    setError(null);
    setLoading(true);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);

    try {
      const isDual = audioMode === 'dual';
      const res = await generateSpeechAudio({
        text: cleanText,
        voiceName,
        language,
        style,
        mode: isDual ? 'dual' : 'single',
        speakerOneName,
        speakerTwoName,
        speakerTwoVoice,
      });

      if (audioUrl) URL.revokeObjectURL(audioUrl);
      const nextUrl = base64ToBlobUrl(res.audioBase64, res.mimeType);
      setAudioUrl(nextUrl);
      setAudioData({ base64: res.audioBase64, mimeType: res.mimeType });

      await saveHistoryItem({
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: user.id,
        type: 'audio',
        title: cleanText.slice(0, 75),
        subtitle: isDual
          ? `${speakerOneName} (${voiceName}) & ${speakerTwoName} (${speakerTwoVoice}) · ${language}`
          : `${voiceName} · ${language}`,
        language,
        createdAt: Date.now(),
        audioBase64: res.audioBase64,
        audioMimeType: res.mimeType,
        audioVoice: isDual ? `${voiceName} & ${speakerTwoVoice}` : voiceName,
        audioText: cleanText,
      });
      onHistorySaved();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to generate audio. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleTranscribe = async () => {
    if (!audioFile) {
      setError('Please select an audio file (MP3, WAV, M4A, or WebM) first.');
      return;
    }
    if (audioFile.size > 18 * 1024 * 1024) {
      setError('Audio file exceeds 18 MB. Please trim or compress the clip and try again.');
      return;
    }

    setError(null);
    setLoading(true);
    setTranscript('');

    try {
      const base64Data = await fileToBase64(audioFile);
      const res = await transcribeAudioFile({
        base64Data,
        mimeType: audioFile.type || 'audio/mp3',
        fileName: audioFile.name,
        language,
      });

      setTranscript(res.transcript);

      await saveHistoryItem({
        id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: user.id,
        type: 'transcript',
        title: `Transcript: ${audioFile.name}`,
        subtitle: `${(audioFile.size / (1024 * 1024)).toFixed(1)} MB · ${language}`,
        language,
        createdAt: Date.now(),
        transcriptText: res.transcript,
      });
      onHistorySaved();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not transcribe this audio file. Please retry.'
      );
    } finally {
      setLoading(false);
    }
  };

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      await el.play();
      setIsPlaying(true);
    }
  };

  const handleSeek = (val: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = val;
    setCurrentTime(val);
  };

  const changeSpeed = (rate: number) => {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  };

  const handleDownload = () => {
    if (!audioUrl) return;
    const a = document.createElement('a');
    a.href = audioUrl;
    a.download = `tubeboost-voiceover-${voiceName.toLowerCase()}-${Date.now()}.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Audio &amp; Translate Studio
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            Generate single-voice narration, 2-speaker podcasts, audio transcripts, or real-time speech translation.
          </p>
        </div>

        {audioMode !== 'translate' && (
          <div className="flex items-center gap-2 shrink-0">
            <Globe className="w-4 h-4 text-violet-300 shrink-0" />
            <select
              aria-label="Audio Language"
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
        )}
      </div>

      {/* Mode Selector */}
      <div className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl glass-panel">
        <button
          type="button"
          onClick={() => {
            if (translatingActive) void stopLiveTranslator(false);
            setAudioMode('single');
            setError(null);
          }}
          className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-all whitespace-nowrap ${
            audioMode === 'single'
              ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white shadow-md'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Volume2 className="w-4 h-4" />
          <span>Voiceover (TTS)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (translatingActive) void stopLiveTranslator(false);
            setAudioMode('dual');
            setError(null);
            if (!text.trim()) setText(SAMPLE_PODCAST_DIALOGUE);
          }}
          className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-all whitespace-nowrap ${
            audioMode === 'dual'
              ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white shadow-md'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>2-Speaker Podcast</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (translatingActive) void stopLiveTranslator(false);
            setAudioMode('transcribe');
            setError(null);
          }}
          className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-all whitespace-nowrap ${
            audioMode === 'transcribe'
              ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white shadow-md'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Mic className="w-4 h-4" />
          <span>Transcribe File</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setAudioMode('translate');
            setError(null);
          }}
          className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-all whitespace-nowrap ${
            audioMode === 'translate'
              ? 'bg-gradient-to-r from-sky-500 via-violet-600 to-rose-500 text-white shadow-md'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Languages className="w-4 h-4" />
          <span>Live Speech Translator</span>
        </button>
      </div>

      {audioMode === 'translate' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-base font-semibold text-white">Real-Time Speech Interpreter</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Speak in any language and hear instant live voice translation powered by Gemini Live Translate.
              </p>
            </div>

            <div>
              <label htmlFor="translate-target" className="block text-xs font-medium text-slate-300 mb-1.5">
                Translate spoken voice into
              </label>
              <select
                id="translate-target"
                disabled={translatingActive}
                value={targetLangCode}
                onChange={(e) => setTargetLangCode(e.target.value)}
                className="glass-input w-full min-h-[44px] rounded-xl px-3.5 text-sm text-white bg-[#0b0e20] disabled:opacity-60"
              >
                {TRANSLATE_TARGETS.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="translate-voice" className="block text-xs font-medium text-slate-300 mb-1.5">
                Output voice
              </label>
              <select
                id="translate-voice"
                disabled={translatingActive}
                value={translateVoice}
                onChange={(e) => setTranslateVoice(e.target.value)}
                className="glass-input w-full min-h-[44px] rounded-xl px-3.5 text-sm text-white bg-[#0b0e20] disabled:opacity-60"
              >
                <option value="mirror">Mirror speaker&apos;s own voice (Recommended)</option>
                {TTS_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.tone}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={translatingConnecting}
              onClick={() => void startLiveTranslator()}
              className={`w-full min-h-[48px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg transition-all ${
                translatingActive
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-gradient-to-r from-sky-500 via-violet-600 to-rose-500 hover:brightness-110 text-white'
              }`}
            >
              {translatingActive ? (
                <>
                  <Square className="w-4 h-4 fill-white" />
                  <span>Stop &amp; Save Translation</span>
                </>
              ) : (
                <>
                  <AudioWaveform className="w-4 h-4" />
                  <span>{translatingConnecting ? 'Connecting...' : 'Start Live Translator'}</span>
                </>
              )}
            </button>

            {translatingActive && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-sky-300">
                  <span>Microphone active</span>
                  <span>Speak clearly</span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-sky-400 to-violet-500 transition-all duration-75"
                    style={{ width: `${Math.max(8, Math.round(translateLevel * 100))}%` }}
                  />
                </div>
              </div>
            )}

            {error && (
              <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-400/35 p-3.5 text-xs text-rose-200">
                {error}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-white">Live Translation Transcript</h2>
              {(sourceLines || translatedLines) && (
                <CopyButton
                  text={`Original:\n${sourceLines}\n\nTranslated:\n${translatedLines}`}
                  label="Copy"
                  compact
                />
              )}
            </div>

            {!sourceLines && !translatedLines ? (
              <div className="py-14 text-center space-y-2">
                <p className="text-sm font-medium text-white">Ready to translate live audio</p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Tap &ldquo;Start Live Translator&rdquo; and speak into your microphone—Gemini speaks the translation back in real time and logs captions here.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="glass-panel-subtle rounded-2xl p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    What you said
                  </p>
                  <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {sourceLines || '...'}
                  </p>
                </div>

                <div className="rounded-2xl bg-sky-500/10 border border-sky-400/25 p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                    Translated speech
                  </p>
                  <p className="text-sm text-white leading-relaxed whitespace-pre-wrap">
                    {translatedLines || '...'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : audioMode === 'transcribe' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={(e) => {
                setAudioFile(e.target.files?.[0] ?? null);
                setError(null);
              }}
              className="hidden"
            />
            <div
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
              }}
              className="cursor-pointer rounded-2xl border-2 border-dashed border-white/15 hover:border-violet-400/50 bg-white/[0.02] p-8 text-center transition-colors"
            >
              <div className="mx-auto w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center text-violet-300 mb-3">
                <Upload className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium text-white">
                {audioFile ? audioFile.name : 'Choose an audio file to transcribe'}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Supports MP3, WAV, M4A, WebM, and OGG up to 18 MB.
              </p>
            </div>

            {audioFile && (
              <div className="flex items-center justify-between text-xs text-slate-300 px-1">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <FileAudio className="w-4 h-4 text-violet-300 shrink-0" />
                  <span className="truncate">{audioFile.name}</span>
                </span>
                <span className="font-mono text-slate-400 shrink-0">
                  {(audioFile.size / (1024 * 1024)).toFixed(2)} MB
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleTranscribe}
              disabled={loading || !audioFile}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-violet-600 via-violet-500 to-rose-500 hover:brightness-110 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg shadow-violet-900/40 transition-all disabled:opacity-50"
            >
              <Mic className="w-4 h-4" />
              <span>{loading ? 'Transcribing Audio...' : 'Transcribe Audio'}</span>
            </button>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-500/15 border border-rose-400/35 p-3.5 text-xs text-rose-200"
              >
                {error}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-white">Audio Transcript</h2>
              {transcript && <CopyButton text={transcript} label="Copy Transcript" compact />}
            </div>

            {loading ? (
              <div className="space-y-2.5" aria-busy="true">
                <div className="h-4 w-full rounded skeleton-shimmer" />
                <div className="h-4 w-11/12 rounded skeleton-shimmer" />
                <div className="h-4 w-4/5 rounded skeleton-shimmer" />
                <div className="h-4 w-2/3 rounded skeleton-shimmer" />
              </div>
            ) : transcript ? (
              <div className="glass-panel-subtle rounded-2xl p-4 text-sm text-slate-200 leading-relaxed whitespace-pre-wrap max-h-[380px] overflow-y-auto">
                {transcript}
              </div>
            ) : (
              <div className="py-12 text-center space-y-1.5">
                <p className="text-sm font-medium text-white">No transcript yet</p>
                <p className="text-xs text-slate-400">
                  Upload any voice memo, interview, or video audio track to turn speech into clean text.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Script & Controls */}
          <div className="lg:col-span-7 glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
            {audioMode === 'dual' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-white/[0.03] border border-white/10">
                <div>
                  <label htmlFor="sp1-name" className="block text-[11px] text-slate-400 mb-1">
                    Speaker 1 Name
                  </label>
                  <input
                    id="sp1-name"
                    type="text"
                    value={speakerOneName}
                    onChange={(e) => setSpeakerOneName(e.target.value)}
                    className="glass-input w-full min-h-[38px] rounded-xl px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label htmlFor="sp2-name" className="block text-[11px] text-slate-400 mb-1">
                    Speaker 2 Name
                  </label>
                  <input
                    id="sp2-name"
                    type="text"
                    value={speakerTwoName}
                    onChange={(e) => setSpeakerTwoName(e.target.value)}
                    className="glass-input w-full min-h-[38px] rounded-xl px-3 text-xs text-white"
                  />
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="tts-script" className="text-xs font-medium text-slate-300">
                  {audioMode === 'dual'
                    ? `Dialogue lines (prefix with "${speakerOneName}:" and "${speakerTwoName}:")`
                    : 'Voiceover script'}
                </label>
                <span className="font-mono text-xs text-slate-400">{text.length} chars</span>
              </div>
              <textarea
                id="tts-script"
                rows={6}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  audioMode === 'dual'
                    ? `${speakerOneName}: Welcome back!\n${speakerTwoName}: Great to be here!`
                    : 'Paste your YouTube intro hook, narration, or Shorts script here...'
                }
                className="glass-input w-full rounded-2xl p-4 text-sm sm:text-base text-white placeholder:text-slate-500 resize-y"
              />
            </div>

            <div>
              <p className="text-xs font-medium text-slate-300 mb-2">Delivery tone</p>
              <div className="flex flex-wrap gap-2">
                {TONE_STYLES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setStyle(item)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all whitespace-nowrap ${
                      style === item
                        ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white shadow-md'
                        : 'bg-white/[0.045] hover:bg-white/[0.1] border border-white/10 text-slate-300'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-violet-600 via-violet-500 to-rose-500 hover:brightness-110 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg shadow-violet-900/40 transition-all disabled:opacity-50"
            >
              <Volume2 className="w-4 h-4" />
              <span>
                {loading
                  ? 'Synthesizing Audio...'
                  : audioMode === 'dual'
                    ? 'Generate Podcast Dialogue'
                    : 'Generate Voiceover'}
              </span>
            </button>
          </div>

          {/* Voice Selection & Player */}
          <div className="lg:col-span-5 space-y-5">
            <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="space-y-2">
                <h2 className="text-sm font-semibold text-white">
                  {audioMode === 'dual' ? `${speakerOneName}'s Voice` : 'Select Voice'}
                </h2>
                <div className="space-y-2">
                  {TTS_VOICES.map((voice) => (
                    <button
                      key={voice.id}
                      type="button"
                      onClick={() => setVoiceName(voice.id)}
                      className={`w-full min-h-[48px] px-4 py-2 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all ${
                        voiceName === voice.id
                          ? 'bg-violet-600/25 border-violet-400/55 text-white'
                          : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-medium text-white">{voice.label}</p>
                        <p className="text-xs text-slate-400">{voice.tone}</p>
                      </div>
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          voiceName === voice.id ? 'bg-violet-400' : 'bg-white/15'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {audioMode === 'dual' && (
                <div className="pt-3 border-t border-white/10">
                  <label htmlFor="sp2-voice" className="block text-xs font-medium text-slate-300 mb-1.5">
                    {speakerTwoName}&apos;s Voice
                  </label>
                  <select
                    id="sp2-voice"
                    value={speakerTwoVoice}
                    onChange={(e) => setSpeakerTwoVoice(e.target.value)}
                    className="glass-input w-full min-h-[42px] rounded-xl px-3.5 text-sm text-white bg-[#0b0e20]"
                  >
                    {TTS_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} — {v.tone}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="glass-panel rounded-2xl p-4 border-rose-400/35 bg-rose-500/10 flex items-center justify-between gap-3"
              >
                <p className="text-xs text-rose-200">{error}</p>
                <button
                  type="button"
                  onClick={handleGenerate}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-500/25 border border-rose-400/40 text-xs text-white inline-flex items-center gap-1.5 shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {loading ? (
              <div className="glass-panel rounded-3xl p-6 space-y-4" aria-busy="true">
                <div className="h-5 w-36 rounded skeleton-shimmer" />
                <div className="h-12 w-full rounded-xl skeleton-shimmer" />
                <div className="h-10 w-40 rounded-xl skeleton-shimmer" />
              </div>
            ) : audioUrl && audioData ? (
              <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
                <audio
                  ref={audioRef}
                  src={audioUrl}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => {
                    setDuration(e.currentTarget.duration || 0);
                    e.currentTarget.playbackRate = playbackRate;
                  }}
                  onEnded={() => setIsPlaying(false)}
                  className="hidden"
                />

                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="font-medium text-white">Studio Playback</span>
                  <span>
                    {audioMode === 'dual' ? `${voiceName} & ${speakerTwoVoice}` : voiceName} · {language}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                    className="min-h-[48px] min-w-[48px] rounded-2xl bg-gradient-to-r from-violet-600 to-rose-500 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95 shrink-0"
                  >
                    {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
                  </button>

                  <div className="flex-1 space-y-1.5">
                    <input
                      type="range"
                      min={0}
                      max={duration || 1}
                      step={0.05}
                      value={Math.min(currentTime, duration || 1)}
                      onChange={(e) => handleSeek(Number(e.target.value))}
                      aria-label="Seek audio position"
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>{formatClock(currentTime)}</span>
                      <span>{formatClock(duration)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-1">
                    {[0.8, 1, 1.25, 1.5].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => changeSpeed(rate)}
                        className={`px-2.5 py-1 rounded-lg font-mono text-xs transition-colors ${
                          playbackRate === rate
                            ? 'bg-violet-500/30 text-white border border-violet-400/40'
                            : 'bg-white/[0.04] text-slate-400 hover:text-white'
                        }`}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleDownload}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download WAV</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="glass-panel-subtle rounded-3xl p-6 text-center space-y-1.5">
                <p className="text-sm font-medium text-white">No audio generated yet</p>
                <p className="text-xs text-slate-400">
                  Enter your script on the left and generate a studio WAV recording.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
