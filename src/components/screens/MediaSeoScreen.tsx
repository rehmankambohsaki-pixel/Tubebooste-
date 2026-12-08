import React, { useEffect, useRef, useState } from 'react';
import { FileVideo, Globe, Image as ImageIcon, RotateCcw, Upload, X } from 'lucide-react';
import { parseSeoStream, streamMediaSeoGeneration } from '../../services/geminiService';
import { saveHistoryItem } from '../../services/historyService';
import { SUPPORTED_LANGUAGES, type SeoSections, type UserAccount } from '../../types';
import { prepareMediaForSeo, type PreparedMedia } from '../../utils/mediaProcessor';
import { SeoResultsView } from '../SeoResultsView';

interface MediaSeoScreenProps {
  user: UserAccount;
  onHistorySaved: () => void;
}

export const MediaSeoScreen: React.FC<MediaSeoScreenProps> = ({ user, onHistorySaved }) => {
  const [language, setLanguage] = useState(user.defaultLanguage || 'English');
  const [note, setNote] = useState('');
  const [fileName, setFileName] = useState('');
  const [media, setMedia] = useState<PreparedMedia | null>(null);
  const [prepProgress, setPrepProgress] = useState<number | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [result, setResult] = useState<SeoSections | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (media?.previewUrl) {
        URL.revokeObjectURL(media.previewUrl);
      }
    };
  }, [media]);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setResult(null);
    setFileName(file.name);
    setPrepProgress(5);

    try {
      if (media?.previewUrl) {
        URL.revokeObjectURL(media.previewUrl);
      }
      const prepared = await prepareMediaForSeo(file, (pct) => setPrepProgress(pct));
      setMedia(prepared);
    } catch (err) {
      setMedia(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load this file. Please try another image or video.'
      );
    } finally {
      setPrepProgress(null);
    }
  };

  const handleAnalyze = async () => {
    if (!media) {
      setError('Please upload an image or video first.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setIsStreaming(true);
    setResult({ titles: [], description: '', hashtags: [], keywords: [], rawText: '' });

    try {
      const finalResult = await streamMediaSeoGeneration({
        base64Data: media.base64Data,
        mimeType: media.mimeType,
        fileName,
        note,
        language,
        signal: controller.signal,
        onChunk: (accumulated) => {
          setResult(parseSeoStream(accumulated));
        },
      });

      setResult(finalResult);

      if (finalResult.titles.length > 0 || finalResult.description.length > 0) {
        await saveHistoryItem({
          id: `media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          userId: user.id,
          type: 'media',
          title: finalResult.titles[0] || fileName || 'Media SEO Analysis',
          subtitle: `${media.summaryNote}${note ? ` · ${note.slice(0, 60)}` : ''}`,
          language,
          createdAt: Date.now(),
          seo: finalResult,
        });
        onHistorySaved();
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError(
        err instanceof Error
          ? err.message
          : 'Could not analyze your media right now. Please tap Retry.'
      );
    } finally {
      setIsStreaming(false);
    }
  };

  const clearMedia = () => {
    if (media?.previewUrl) {
      URL.revokeObjectURL(media.previewUrl);
    }
    setMedia(null);
    setFileName('');
    setResult(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Photo / Video to SEO
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            Upload a thumbnail, photo, or video clip—Gemini analyzes the visuals and builds your SEO package.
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

      {/* Upload & Preview Panel */}
      <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          onChange={(e) => handleFileSelected(e.target.files?.[0])}
          className="hidden"
        />

        {!media && prepProgress === null && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleFileSelected(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
            }}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 sm:p-12 text-center transition-colors ${
              dragActive
                ? 'border-violet-400 bg-violet-500/10'
                : 'border-white/15 hover:border-violet-400/50 bg-white/[0.02]'
            }`}
          >
            <div className="mx-auto w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center text-violet-300 mb-3">
              <Upload className="w-6 h-6" />
            </div>
            <p className="text-base font-medium text-white">
              Drop an image or video here, or tap to browse
            </p>
            <p className="text-xs text-slate-400 mt-1.5">
              Supports JPG, PNG, WebP, MP4, WebM, and MOV. Large files are automatically compressed or frame-sampled.
            </p>
          </div>
        )}

        {prepProgress !== null && (
          <div className="rounded-2xl glass-panel-subtle p-6 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>Optimizing media for Gemini analysis...</span>
              <span className="font-mono text-violet-300">{prepProgress}%</span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-violet-500 to-rose-500 transition-all duration-200"
                style={{ width: `${prepProgress}%` }}
              />
            </div>
          </div>
        )}

        {media && prepProgress === null && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 relative rounded-2xl overflow-hidden bg-black/40 border border-white/10">
              {media.kind === 'image' ? (
                <img
                  src={media.previewUrl}
                  alt={fileName || 'Uploaded preview'}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-64 object-contain mx-auto"
                />
              ) : (
                <video
                  src={media.previewUrl}
                  controls
                  className="w-full max-h-64 object-contain mx-auto"
                />
              )}
              <button
                type="button"
                onClick={clearMedia}
                aria-label="Remove uploaded media"
                className="absolute top-2.5 right-2.5 min-h-[36px] min-w-[36px] rounded-xl bg-black/70 hover:bg-black/90 text-white flex items-center justify-center border border-white/15"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="px-3.5 py-2.5 border-t border-white/10 flex items-center gap-2 text-xs text-slate-300">
                {media.kind === 'image' ? (
                  <ImageIcon className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                ) : (
                  <FileVideo className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                )}
                <span className="truncate">{fileName}</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-400 shrink-0">{media.summaryNote}</span>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div>
                <label htmlFor="media-context-note" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Optional context or target angle
                </label>
                <textarea
                  id="media-context-note"
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Example: This is a tutorial on budget studio lighting for beginner YouTubers..."
                  className="glass-input w-full rounded-2xl p-3.5 text-sm text-white placeholder:text-slate-500 resize-y"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-slate-200 transition-colors"
                >
                  Change File
                </button>
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={isStreaming}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-violet-500 to-rose-500 hover:brightness-110 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg shadow-violet-900/40 transition-all disabled:opacity-50"
                >
                  <span>{isStreaming ? 'Analyzing Media...' : 'Analyze & Generate SEO'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="glass-panel rounded-2xl p-5 border-rose-400/35 bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <p className="text-sm text-rose-200">{error}</p>
          {media && (
            <button
              type="button"
              onClick={handleAnalyze}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/40 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {(result || isStreaming) && (
        <SeoResultsView
          result={result}
          isStreaming={isStreaming}
          onRegenerate={media ? handleAnalyze : undefined}
          language={language}
        />
      )}
    </div>
  );
};
