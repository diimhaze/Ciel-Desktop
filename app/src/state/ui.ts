import { create } from 'zustand';

export type SidePanel = 'up-next' | 'lyrics' | null;
export type FullScreenPanel = 'lyrics' | 'queue' | null;
export type FullScreenTheme = 'simple' | 'glassy';
export type ThemePreference = 'system' | 'light' | 'dark';
export type FullScreenPhase = 'closed' | 'opening' | 'open' | 'closing';

interface UiState {
  /** The right-hand glass panel (report §7); one of Up Next or Lyrics at a time. */
  sidePanel: SidePanel;
  toggleSidePanel: (panel: Exclude<SidePanel, null>) => void;
  closeSidePanel: () => void;
  /** The full-screen player: artwork, controls and lyrics over the artwork's mesh (report §7). */
  fullScreen: boolean;
  fullScreenPhase: FullScreenPhase;
  /** Full-screen backdrop style: 'simple' (colored mesh) or 'glassy' (frosted refractive glass). */
  fullScreenTheme: FullScreenTheme;
  setFullScreenTheme: (theme: FullScreenTheme) => void;
  /** Remembered right-hand column in the full-screen player; closed by default. */
  fullScreenPanel: FullScreenPanel;
  setFullScreenPanel: (panel: FullScreenPanel) => void;
  setFullScreen: (open: boolean) => void;
  setFullScreenPhase: (phase: FullScreenPhase) => void;
  finishCloseFullScreen: () => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  /** The sidebar as a drawer, below 484px where it's otherwise hidden. */
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  /** The extension install banner, dismissed for this tab only. */
  installBannerDismissed: boolean;
  dismissInstallBanner: () => void;
  /** Appearance: follows the OS ('system'), or forced 'light' / 'dark'. */
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  /** Open modals that push the underlying surface back. */
  modalDepth: number;
  pushModalDepth: () => void;
  popModalDepth: () => void;
  /** Audio Pipeline telemetry sheet opened from QualityBadge (miniplayer or full-screen). */
  audioPipelineOpen: boolean;
  setAudioPipelineOpen: (open: boolean) => void;
  /** Android-parity Automix overview popup opened from player menu or Mixing label. */
  automixOverviewOpen: boolean;
  setAutomixOverviewOpen: (open: boolean) => void;
  /** Monotonic token bumped by keyboard volume/mute shortcuts to briefly slide out the VolumeControl. */
  volumeRevealToken: number;
  revealVolume: () => void;
}

const SIDEBAR_KEY = 'ciel:sidebar-collapsed';
const BANNER_KEY = 'ciel:install-banner-dismissed';
const THEME_KEY = 'ciel:theme';
const FS_PANEL_KEY = 'ciel:fs-panel';
const FS_THEME_KEY = 'ciel:fs-theme';

function readPreference(key: string, session = false): string | null {
  try { return (session ? sessionStorage : localStorage).getItem(key); }
  catch { return null; }
}

function writePreference(key: string, value: string | null, session = false): void {
  try {
    const storage = session ? sessionStorage : localStorage;
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch { /* The current session still uses the live preference. */ }
}

function readInitialFsPanel(): FullScreenPanel {
  const saved = readPreference(FS_PANEL_KEY);
  return saved === 'lyrics' || saved === 'queue' ? saved : null;
}

function readInitialFsTheme(): FullScreenTheme {
  const saved = readPreference(FS_THEME_KEY);
  return saved === 'glassy' ? 'glassy' : 'simple';
}
const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');

function resolveTheme(pref: ThemePreference): 'light' | 'dark' {
  return pref === 'system' ? (darkMedia.matches ? 'dark' : 'light') : pref;
}

function applyTheme(pref: ThemePreference, animate: boolean) {
  const resolved = resolveTheme(pref);
  const current = document.documentElement.dataset.theme;
  if (current === resolved) return;
  const commit = () => {
    document.documentElement.dataset.theme = resolved;
  };
  if (animate && typeof document.startViewTransition === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.startViewTransition(commit);
  } else {
    commit();
  }
}

function readInitialTheme(): ThemePreference {
  const saved = readPreference(THEME_KEY);
  const pref: ThemePreference = saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'dark';
  document.documentElement.dataset.theme = resolveTheme(pref);
  return pref;
}

export const useUi = create<UiState>()((set) => ({
  sidePanel: null,
  toggleSidePanel: (panel) => set((s) => ({ sidePanel: s.sidePanel === panel ? null : panel })),
  closeSidePanel: () => set({ sidePanel: null }),
  fullScreen: false,
  fullScreenPhase: 'closed',
  fullScreenTheme: readInitialFsTheme(),
  setFullScreenTheme: (fullScreenTheme) => {
    set({ fullScreenTheme });
    writePreference(FS_THEME_KEY, fullScreenTheme);
  },
  fullScreenPanel: readInitialFsPanel(),
  setFullScreenPanel: (fullScreenPanel) => {
    set({ fullScreenPanel });
    writePreference(FS_PANEL_KEY, fullScreenPanel);
  },
  setFullScreen: (open) =>
    set((s) => {
      if (open) {
        if (s.fullScreenPhase === 'open' || s.fullScreenPhase === 'opening') return s;
        return { fullScreen: true, fullScreenPhase: 'opening' };
      }
      if (s.fullScreenPhase === 'closed' || s.fullScreenPhase === 'closing') return s;
      return { fullScreen: true, fullScreenPhase: 'closing' };
    }),
  setFullScreenPhase: (phase) => set({ fullScreenPhase: phase, fullScreen: phase !== 'closed' }),
  finishCloseFullScreen: () =>
    set((s) => (s.fullScreenPhase === 'closing' ? { fullScreenPhase: 'closed', fullScreen: false } : s)),
  sidebarCollapsed: readPreference(SIDEBAR_KEY) === '1',
  setSidebarCollapsed: (sidebarCollapsed) => {
    set({ sidebarCollapsed });
    writePreference(SIDEBAR_KEY, sidebarCollapsed ? '1' : '0');
  },
  drawerOpen: false,
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  installBannerDismissed: readPreference(BANNER_KEY, true) === '1',
  dismissInstallBanner: () => {
    set({ installBannerDismissed: true });
    writePreference(BANNER_KEY, '1', true);
  },
  theme: readInitialTheme(),
  setTheme: (theme) => {
    applyTheme(theme, true);
    set({ theme });
    writePreference(THEME_KEY, theme);
  },
  modalDepth: 0,
  pushModalDepth: () => set((s) => ({ modalDepth: s.modalDepth + 1 })),
  popModalDepth: () => set((s) => ({ modalDepth: Math.max(0, s.modalDepth - 1) })),
  audioPipelineOpen: false,
  setAudioPipelineOpen: (audioPipelineOpen) => set({ audioPipelineOpen }),
  automixOverviewOpen: false,
  setAutomixOverviewOpen: (automixOverviewOpen) => set({ automixOverviewOpen }),
  volumeRevealToken: 0,
  revealVolume: () => set((s) => ({ volumeRevealToken: s.volumeRevealToken + 1 })),
}));

darkMedia.addEventListener('change', () => {
  if (useUi.getState().theme === 'system') applyTheme('system', true);
});

// For browser-driven tests, next to __bcPlayer.
if (import.meta.env.DEV) Object.assign(window, { __bcUi: useUi });
