import { create } from 'zustand';

export const EQ_FREQUENCIES = [60, 250, 1000, 4000, 12000] as const;
export const FLAT_EQ = [0, 0, 0, 0, 0] as const;
export const SPATIAL_MODES = ['Widen', 'Crossfeed', 'Speakers'] as const;
export type SpatialMode = typeof SPATIAL_MODES[number];

export type AudioLabSettings = {
  spatial: boolean;
  spatialMode: SpatialMode;
  spatialAmount: number;
  crossfeedCutoff: number;
  crossfeedFeed: number;
  speakerAngle: number;
  eightD: boolean;
  eightDSpeed: number;
  eightDDepth: number;
  reverb: boolean;
  reverbMix: number;
  reverbRoomSize: number;
  reverbDamping: number;
  reverbWet: number;
  reverbDry: number;
  reverbWidth: number;
  reverbPreDelay: number;
  reverbLowCut: number;
  equalizer: boolean;
  bands: number[];
};

export const DEFAULT_AUDIO_LAB: AudioLabSettings = {
  spatial: false, spatialMode: 'Widen', spatialAmount: 1, crossfeedCutoff: 700, crossfeedFeed: 4.5, speakerAngle: 30,
  eightD: false, eightDSpeed: 0.15, eightDDepth: 0.85,
  reverb: false, reverbMix: 0.5, reverbRoomSize: 0.55, reverbDamping: 0.45,
  reverbWet: 0.6, reverbDry: 1, reverbWidth: 1, reverbPreDelay: 12, reverbLowCut: 180,
  equalizer: false, bands: [...FLAT_EQ],
};

const ranges = {
  spatialAmount: [0, 1], crossfeedCutoff: [300, 2000], crossfeedFeed: [1, 15], speakerAngle: [5, 90],
  eightDSpeed: [0.05, 0.5], eightDDepth: [0, 1], reverbMix: [0, 1], reverbRoomSize: [0, 1],
  reverbDamping: [0, 1], reverbWet: [0, 1], reverbDry: [0, 1], reverbWidth: [0, 1],
  reverbPreDelay: [0, 150], reverbLowCut: [10, 2000],
} as const;
type NumericSetting = keyof typeof ranges;
const STORAGE_KEY = 'app.ciel.haze:audio-lab:v1';
let pendingSettings: string | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

export function flushAudioLabSettings() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  if (pendingSettings === null) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, pendingSettings);
    pendingSettings = null;
  } catch { /* Retry on the next change or page hide. */ }
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', flushAudioLabSettings);
export const clampBand = (value: number) => Number.isFinite(value) ? Math.max(-12, Math.min(12, value)) : 0;
export const clampAmount = (value: number) => Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 25;

export function normalizeAudioLab(saved: Partial<AudioLabSettings>): AudioLabSettings {
  const result = { ...DEFAULT_AUDIO_LAB };
  for (const key of Object.keys(DEFAULT_AUDIO_LAB) as (keyof AudioLabSettings)[]) {
    if (saved[key] !== undefined) Object.assign(result, { [key]: saved[key] });
  }
  for (const key of Object.keys(ranges) as NumericSetting[]) {
    const [min, max] = ranges[key];
    const value = result[key];
    result[key] = Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : DEFAULT_AUDIO_LAB[key];
  }
  result.spatialMode = SPATIAL_MODES.includes(result.spatialMode) ? result.spatialMode : 'Widen';
  for (const key of ['spatial', 'eightD', 'reverb', 'equalizer'] as const) result[key] = result[key] === true;
  result.bands = EQ_FREQUENCIES.map((_, i) => clampBand(result.bands?.[i] ?? 0));
  return result;
}

function readSettings(): AudioLabSettings {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<AudioLabSettings> & { reverbAmount?: number };
    // The original Audio Lab used the spatial switch for 8D movement.
    if (!('eightD' in saved) && 'reverbAmount' in saved) {
      return normalizeAudioLab({ ...saved, eightD: saved.spatial, spatial: false,
        reverbMix: clampAmount(saved.reverbAmount ?? 25) / 100 });
    }
    return normalizeAudioLab(saved);
  } catch { return normalizeAudioLab({}); }
}

export const useAudioLab = create<AudioLabSettings & {
  update: (settings: Partial<AudioLabSettings>) => void;
  reset: () => void;
}>((set, get) => ({
  ...readSettings(),
  update: (patch) => {
    const { update: _update, reset: _reset, ...current } = get();
    const settings = normalizeAudioLab({ ...current, ...patch });
    set(settings);
    pendingSettings = JSON.stringify(settings);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushAudioLabSettings, 250);
  },
  reset: () => get().update({ ...DEFAULT_AUDIO_LAB, bands: [...FLAT_EQ] }),
}));

export function audioLabEnabled(settings: AudioLabSettings): boolean {
  return (settings.spatial && settings.spatialAmount > 0) || settings.eightD || settings.reverb ||
    settings.equalizer;
}
