import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { ChatMessage, GroundingSource, HistoryItem, SeoSections } from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

const AUDIO_DB_NAME = 'tubeboost_audio_cache_v1';
const AUDIO_DB_VERSION = 1;
const AUDIO_STORE = 'audio_blobs';

function openAudioDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(AUDIO_DB_NAME, AUDIO_DB_VERSION);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(AUDIO_STORE)) {
        idb.createObjectStore(AUDIO_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open local audio cache'));
  });
}

async function cacheLocalAudio(id: string, audioBase64: string): Promise<void> {
  try {
    const idb = await openAudioDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(AUDIO_STORE, 'readwrite');
      tx.objectStore(AUDIO_STORE).put({ id, audioBase64 });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Best-effort local audio cache
  }
}

async function getLocalAudio(id: string): Promise<string | undefined> {
  try {
    const idb = await openAudioDatabase();
    return await new Promise<string | undefined>((resolve) => {
      const tx = idb.transaction(AUDIO_STORE, 'readonly');
      const req = tx.objectStore(AUDIO_STORE).get(id);
      req.onsuccess = () => {
        const res = req.result as { id: string; audioBase64?: string } | undefined;
        resolve(res?.audioBase64);
      };
      req.onerror = () => resolve(undefined);
    });
  } catch {
    return undefined;
  }
}

async function deleteLocalAudio(id: string): Promise<void> {
  try {
    const idb = await openAudioDatabase();
    await new Promise<void>((resolve) => {
      const tx = idb.transaction(AUDIO_STORE, 'readwrite');
      tx.objectStore(AUDIO_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore local cache cleanup failures
  }
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return cleaned || `item_${Date.now()}`;
}

function cleanSources(sources?: GroundingSource[]): Array<{ title: string; uri: string }> | undefined {
  if (!sources || sources.length === 0) return undefined;
  return sources.slice(0, 25).map((s) => ({
    title: String(s.title || s.uri || '').slice(0, 240),
    uri: String(s.uri || '').slice(0, 600),
  }));
}

function cleanSeo(seo?: SeoSections): Record<string, unknown> | undefined {
  if (!seo) return undefined;
  return {
    titles: (seo.titles ?? []).slice(0, 10).map((t) => String(t).slice(0, 240)),
    description: String(seo.description ?? '').slice(0, 12000),
    hashtags: (seo.hashtags ?? []).slice(0, 50).map((h) => String(h).slice(0, 80)),
    keywords: (seo.keywords ?? []).slice(0, 50).map((k) => String(k).slice(0, 80)),
    rawText: String(seo.rawText ?? '').slice(0, 25000),
  };
}

function cleanChatMessages(messages?: ChatMessage[]): Array<Record<string, unknown>> | undefined {
  if (!messages || messages.length === 0) return undefined;
  return messages.slice(-150).map((m) => {
    const cleaned: Record<string, unknown> = {
      id: String(m.id || `m_${Date.now()}`).slice(0, 128),
      role: m.role === 'user' ? 'user' : 'model',
      text: String(m.text || '').slice(0, 16000),
      timestamp: typeof m.timestamp === 'number' && m.timestamp > 0 ? m.timestamp : Date.now(),
    };
    const srcs = cleanSources(m.sources);
    if (srcs && srcs.length > 0) {
      cleaned.sources = srcs;
    }
    return cleaned;
  });
}

function buildUpdateFields(item: HistoryItem): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    title: (item.title.trim() || 'Untitled creation').slice(0, 240),
    subtitle: (item.subtitle ?? '').trim().slice(0, 300),
    updatedAt: serverTimestamp(),
  };

  if (item.language) {
    fields.language = item.language.trim().slice(0, 40);
  }
  const seo = cleanSeo(item.seo);
  if (seo) fields.seo = seo;

  const sources = cleanSources(item.sources);
  if (sources) fields.sources = sources;

  if (item.studioMarkdown !== undefined) {
    fields.studioMarkdown = item.studioMarkdown.slice(0, 80000);
  }
  const chatMessages = cleanChatMessages(item.chatMessages);
  if (chatMessages) fields.chatMessages = chatMessages;

  if (item.audioMimeType) {
    fields.audioMimeType = item.audioMimeType.slice(0, 60);
  }
  if (item.audioVoice) {
    fields.audioVoice = item.audioVoice.slice(0, 80);
  }
  if (item.audioText !== undefined) {
    fields.audioText = item.audioText.slice(0, 25000);
  }
  if (item.transcriptText !== undefined) {
    fields.transcriptText = item.transcriptText.slice(0, 80000);
  }

  return fields;
}

export async function saveHistoryItem(item: HistoryItem): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || uid !== item.userId) return;

  if (item.audioBase64) {
    await cacheLocalAudio(item.id, item.audioBase64);
  }

  const safeId = sanitizeId(item.id);
  const path = `users/${uid}/history/${safeId}`;
  const docRef = doc(db, 'users', uid, 'history', safeId);

  const allowedType = ['seo', 'media', 'studio', 'chat', 'audio', 'transcript'].includes(item.type)
    ? item.type
    : 'seo';

  let existingSnap;
  try {
    existingSnap = await getDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  const mutableFields = buildUpdateFields(item);

  if (existingSnap && existingSnap.exists()) {
    try {
      await updateDoc(docRef, mutableFields);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    return;
  }

  const createPayload: Record<string, unknown> = {
    ...mutableFields,
    id: safeId,
    userId: uid,
    type: allowedType,
    createdAtMs: typeof item.createdAt === 'number' && item.createdAt > 0 ? item.createdAt : Date.now(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(docRef, createPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function getUserHistory(userId: string): Promise<HistoryItem[]> {
  const uid = auth.currentUser?.uid;
  if (!uid || uid !== userId) return [];

  const path = `users/${uid}/history`;
  try {
    const q = query(
      collection(db, 'users', uid, 'history'),
      where('userId', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    const items: HistoryItem[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        userId: String(data.userId || uid),
        type: data.type,
        title: String(data.title || 'Untitled'),
        subtitle: String(data.subtitle || ''),
        language: typeof data.language === 'string' ? data.language : undefined,
        createdAt:
          typeof data.createdAtMs === 'number'
            ? data.createdAtMs
            : typeof data.createdAt?.toMillis === 'function'
              ? data.createdAt.toMillis()
              : Date.now(),
        seo: data.seo as SeoSections | undefined,
        sources: data.sources as GroundingSource[] | undefined,
        studioMarkdown: typeof data.studioMarkdown === 'string' ? data.studioMarkdown : undefined,
        chatMessages: data.chatMessages as ChatMessage[] | undefined,
        audioMimeType: typeof data.audioMimeType === 'string' ? data.audioMimeType : undefined,
        audioVoice: typeof data.audioVoice === 'string' ? data.audioVoice : undefined,
        audioText: typeof data.audioText === 'string' ? data.audioText : undefined,
        transcriptText: typeof data.transcriptText === 'string' ? data.transcriptText : undefined,
      };
    });

    items.sort((a, b) => b.createdAt - a.createdAt);

    await Promise.all(
      items
        .filter((i) => i.type === 'audio')
        .map(async (i) => {
          const cached = await getLocalAudio(i.id);
          if (cached) {
            i.audioBase64 = cached;
          }
        })
    );

    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteHistoryItem(id: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = sanitizeId(id);
  const path = `users/${uid}/history/${safeId}`;
  await deleteLocalAudio(safeId);
  try {
    await deleteDoc(doc(db, 'users', uid, 'history', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function clearUserHistory(userId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || uid !== userId) return;
  const path = `users/${uid}/history`;

  try {
    const q = query(
      collection(db, 'users', uid, 'history'),
      where('userId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;

    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
      await deleteLocalAudio(d.id);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
