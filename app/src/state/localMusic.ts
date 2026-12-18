import { openDB, type DBSchema } from 'idb';
import { create } from 'zustand';
import type { Track } from '@/data/music/types';
import { applyAudioTags, readAudioTagPrefix } from './audioTags';

export interface LocalMusicEntry {
  id: string;
  track: Track;
  ext: string;
  addedAt: number;
  name: string;
}

interface MusicDB extends DBSchema {
  tracks: { key: string; value: LocalMusicEntry };
  audio: { key: string; value: Blob };
}

let connection: ReturnType<typeof openDB<MusicDB>> | undefined;
let loadingLibrary: Promise<void> | null = null;
let loadingChanges: Map<string, LocalMusicEntry | null> | null = null;
const database = () => connection ??= openDB<MusicDB>('ciel-local-music', 2, {
  upgrade(db, oldVersion, _newVersion, transaction) {
    if (oldVersion < 1) db.createObjectStore('tracks', { keyPath: 'id' });
    if (oldVersion < 2) db.createObjectStore('audio');
    if (oldVersion === 1) {
      // Move legacy blobs out of the records read by the library list.
      void (async () => {
        let cursor = await transaction.objectStore('tracks').openCursor();
        while (cursor) {
          const { blob, ...metadata } = cursor.value as LocalMusicEntry & { blob?: Blob };
          if (blob) {
            await transaction.objectStore('audio').put(blob, metadata.id);
            await cursor.update(metadata);
          }
          cursor = await cursor.continue();
        }
      })().catch(() => { try { transaction.abort(); } catch { /* Already closed. */ } });
    }
  },
  blocking() { void connection?.then((db) => db.close()); connection = undefined; },
  terminated() { connection = undefined; },
}).catch((error: unknown) => { connection = undefined; throw error; });

export async function getLocalMusic(id: string) {
  const db = await database();
  const [entry, blob] = await Promise.all([db.get('tracks', id), db.get('audio', id)]);
  return entry && blob ? { ...entry, blob } : undefined;
}

function filenameMetadata(name: string, id: string): Track {
  const stem = name.replace(/\.[^.]+$/, '');
  const split = stem.indexOf(' - ');
  const artist = split > 0 ? stem.slice(0, split).trim() : '';
  return {
    videoId: id, title: (split > 0 ? stem.slice(split + 3).trim() : stem) || name,
    artists: artist ? [{ id: null, name: artist }] : [], album: null, durationSec: null,
    explicit: false, thumbnail: null, index: null, plays: null,
  };
}

async function durationOf(file: File): Promise<number | null> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<number | null>((resolve) => {
      const audio = new Audio();
      const done = (duration: number | null) => {
        clearTimeout(timer);
        audio.onloadedmetadata = null;
        audio.onerror = null;
        audio.removeAttribute('src');
        audio.load();
        resolve(duration);
      };
      const timer = setTimeout(() => done(null), 5000);
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : null);
      audio.onerror = () => done(null);
      audio.src = url;
    });
  } finally { URL.revokeObjectURL(url); }
}

interface LocalMusicState {
  entries: LocalMusicEntry[];
  loaded: boolean;
  load: () => Promise<void>;
  importFiles: (files: File[], onProgress?: (progress: ImportProgress) => void) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export interface ImportProgress { completed: number; total: number; name: string }

export const useLocalMusic = create<LocalMusicState>()((set, get) => ({
  entries: [], loaded: false,
  async load() {
    if (loadingLibrary) return loadingLibrary;
    if (get().loaded) return;
    const changes = new Map<string, LocalMusicEntry | null>();
    loadingChanges = changes;
    loadingLibrary = (async () => {
      const entries = await (await database()).getAll('tracks');
      const merged = new Map(entries.map((entry) => [entry.id, entry]));
      for (const [id, entry] of changes) {
        if (entry) merged.set(id, entry);
        else merged.delete(id);
      }
      set({ entries: [...merged.values()].sort((a, b) => b.addedAt - a.addedAt), loaded: true });
    })().finally(() => { loadingLibrary = null; loadingChanges = null; });
    return loadingLibrary;
  },
  async importFiles(files, onProgress) {
    const db = await database();
    let completed = 0;
    for (const file of files) {
      onProgress?.({ completed, total: files.length, name: file.name });
      const id = 'local:' + crypto.randomUUID();
      let track = filenameMetadata(file.name, id);
      const [prefix, duration] = await Promise.all([
        readAudioTagPrefix(file).catch(() => null), durationOf(file),
      ]);
      if (prefix) track = applyAudioTags(track, prefix);
      track.durationSec = duration;
      const entry: LocalMusicEntry = {
        id, track, name: file.name, addedAt: Date.now(),
        ext: file.name.split('.').pop()?.toLowerCase() || 'audio',
      };
      const tx = db.transaction(['tracks', 'audio'], 'readwrite');
      await Promise.all([tx.objectStore('audio').put(file, id), tx.objectStore('tracks').put(entry), tx.done]);
      loadingChanges?.set(id, entry);
      set((s) => ({ entries: [entry, ...s.entries] }));
      onProgress?.({ completed: ++completed, total: files.length, name: file.name });
    }
    set({ loaded: true });
  },
  async remove(id) {
    const tx = (await database()).transaction(['tracks', 'audio'], 'readwrite');
    await Promise.all([tx.objectStore('tracks').delete(id), tx.objectStore('audio').delete(id), tx.done]);
    loadingChanges?.set(id, null);
    set((s) => ({ entries: s.entries.filter((entry) => entry.id !== id) }));
  },
}));
