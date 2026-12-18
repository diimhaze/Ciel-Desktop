import { openDB, type DBSchema } from 'idb';
import { create } from 'zustand';
import type { Track } from '@/data/music/types';
import { applyAudioTags } from './audioTags';

export interface LocalMusicEntry {
  id: string;
  track: Track;
  blob: Blob;
  ext: string;
  addedAt: number;
  name: string;
}

interface MusicDB extends DBSchema {
  tracks: { key: string; value: LocalMusicEntry };
}

let connection: ReturnType<typeof openDB<MusicDB>> | undefined;
let loadingLibrary: Promise<void> | null = null;
let loadingChanges: Map<string, LocalMusicEntry | null> | null = null;
const database = () => connection ??= openDB<MusicDB>('ciel-local-music', 1, {
  upgrade(db) { db.createObjectStore('tracks', { keyPath: 'id' }); },
  blocking() { void connection?.then((db) => db.close()); connection = undefined; },
  terminated() { connection = undefined; },
}).catch((error: unknown) => { connection = undefined; throw error; });

export async function getLocalMusic(id: string) {
  return (await database()).get('tracks', id);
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
  importFiles: (files: File[]) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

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
  async importFiles(files) {
    const db = await database();
    for (const file of files) {
      const id = 'local:' + crypto.randomUUID();
      let track = filenameMetadata(file.name, id);
      const [prefix, duration] = await Promise.all([
        file.slice(0, 1024 * 1024).arrayBuffer().catch(() => null), durationOf(file),
      ]);
      if (prefix) track = applyAudioTags(track, new Uint8Array(prefix));
      track.durationSec = duration;
      const entry: LocalMusicEntry = {
        id, track, blob: file, name: file.name, addedAt: Date.now(),
        ext: file.name.split('.').pop()?.toLowerCase() || 'audio',
      };
      await db.put('tracks', entry);
      loadingChanges?.set(id, entry);
      set((s) => ({ entries: [entry, ...s.entries] }));
    }
    set({ loaded: true });
  },
  async remove(id) {
    await (await database()).delete('tracks', id);
    loadingChanges?.set(id, null);
    set((s) => ({ entries: s.entries.filter((entry) => entry.id !== id) }));
  },
}));
