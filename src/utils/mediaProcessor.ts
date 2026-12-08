export interface PreparedMedia {
  base64Data: string;
  mimeType: string;
  previewUrl: string;
  kind: 'image' | 'video';
  summaryNote: string;
}

function blobToBase64(blob: Blob, onProgress?: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.min(95, Math.round((evt.loaded / evt.total) * 95)));
      }
    };
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(blob);
  });
}

function compressImage(file: File, onProgress?: (pct: number) => void): Promise<PreparedMedia> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        onProgress?.(35);
        const maxSide = 1600;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const scale = maxSide / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Image processing is not supported in this browser.');
        }
        ctx.drawImage(img, 0, 0, width, height);
        onProgress?.(65);

        const blob = await new Promise<Blob>((res, rej) => {
          canvas.toBlob(
            (b) => (b ? res(b) : rej(new Error('Failed to optimize image.'))),
            'image/jpeg',
            0.85
          );
        });

        const base64Data = await blobToBase64(blob, onProgress);
        onProgress?.(100);
        resolve({
          base64Data,
          mimeType: 'image/jpeg',
          previewUrl: url,
          kind: 'image',
          summaryNote: `Optimized image (${width}x${height})`,
        });
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('This image file appears damaged or uses an unsupported format.'));
    };
    img.src = url;
  });
}

function extractVideoStoryboard(file: File, onProgress?: (pct: number) => void): Promise<PreparedMedia> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const cleanupError = (message: string) => {
      URL.revokeObjectURL(url);
      reject(new Error(message));
    };

    video.onerror = () => cleanupError('Could not decode this video. Try MP4 or WebM format.');

    video.onloadedmetadata = async () => {
      try {
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4;
        const cols = 3;
        const rows = 2;
        const totalFrames = cols * rows;
        const tileW = 480;
        const ratio = video.videoWidth && video.videoHeight ? video.videoHeight / video.videoWidth : 9 / 16;
        const tileH = Math.max(180, Math.min(480, Math.round(tileW * ratio)));

        const canvas = document.createElement('canvas');
        canvas.width = tileW * cols;
        canvas.height = tileH * rows;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Video frame extraction is unavailable.');
        }

        for (let i = 0; i < totalFrames; i++) {
          const targetTime = Math.min(duration - 0.05, Math.max(0, ((i + 0.5) / totalFrames) * duration));
          await new Promise<void>((seekDone, seekErr) => {
            const onSeeked = () => {
              video.removeEventListener('seeked', onSeeked);
              seekDone();
            };
            const onErr = () => {
              video.removeEventListener('seeked', onSeeked);
              seekErr(new Error('Failed seeking video frame.'));
            };
            video.addEventListener('seeked', onSeeked, { once: true });
            video.addEventListener('error', onErr, { once: true });
            video.currentTime = targetTime;
          });

          const col = i % cols;
          const row = Math.floor(i / cols);
          ctx.drawImage(video, col * tileW, row * tileH, tileW, tileH);
          onProgress?.(Math.round(((i + 1) / totalFrames) * 80));
        }

        const blob = await new Promise<Blob>((res, rej) => {
          canvas.toBlob(
            (b) => (b ? res(b) : rej(new Error('Failed to create video storyboard.'))),
            'image/jpeg',
            0.84
          );
        });

        const base64Data = await blobToBase64(blob);
        onProgress?.(100);
        resolve({
          base64Data,
          mimeType: 'image/jpeg',
          previewUrl: url,
          kind: 'video',
          summaryNote: `Sampled 6 key frames from ${Math.round(duration)}s video (${(file.size / (1024 * 1024)).toFixed(1)} MB)`,
        });
      } catch (err) {
        cleanupError(err instanceof Error ? err.message : 'Failed to process large video.');
      }
    };

    video.src = url;
  });
}

export async function prepareMediaForSeo(
  file: File,
  onProgress?: (pct: number) => void
): Promise<PreparedMedia> {
  if (file.type.startsWith('image/')) {
    onProgress?.(15);
    return await compressImage(file, onProgress);
  }

  if (file.type.startsWith('video/')) {
    const maxDirectBytes = 14 * 1024 * 1024;
    if (file.size <= maxDirectBytes) {
      onProgress?.(10);
      const previewUrl = URL.createObjectURL(file);
      const base64Data = await blobToBase64(file, onProgress);
      onProgress?.(100);
      return {
        base64Data,
        mimeType: file.type || 'video/mp4',
        previewUrl,
        kind: 'video',
        summaryNote: `Direct video upload (${(file.size / (1024 * 1024)).toFixed(1)} MB)`,
      };
    }
    return await extractVideoStoryboard(file, onProgress);
  }

  throw new Error('Unsupported file type. Please upload an image (JPG, PNG, WebP) or video (MP4, WebM, MOV).');
}
