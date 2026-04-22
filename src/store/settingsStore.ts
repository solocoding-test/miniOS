import { create } from "zustand";
import type { DesktopSettings } from "@/lib/types";
import { DEFAULT_SETTINGS } from "@/lib/constants";

interface SettingsStore {
  settings: DesktopSettings;
  isInitialized: boolean;

  init: () => void;
  setWallpaper: (wallpaper: DesktopSettings["wallpaper"]) => void;
  setShellPrompt: (prompt: string) => void;
  setTerminalFontSize: (size: number) => void;
  setTerminalFontFamily: (family: string) => void;
  resetToDefault: () => void;
}

const STORAGE_KEY = "miniOS-settings";

const loadSettings = (): DesktopSettings | null => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch (e) {
    console.error("Failed to load settings:", e);
  }
  return null;
};

const saveSettings = (settings: DesktopSettings) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (e) {
    console.error("Failed to save settings:", e);
  }
};

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  settings: { ...DEFAULT_SETTINGS },
  isInitialized: false,

  init: () => {
    const saved = loadSettings();
    if (saved) {
      set({ settings: saved, isInitialized: true });
    } else {
      set({ isInitialized: true });
    }
  },

  setWallpaper: (wallpaper) => {
    const newSettings = { ...get().settings, wallpaper };
    set({ settings: newSettings });
    saveSettings(newSettings);
  },

  setShellPrompt: (prompt) => {
    const newSettings = {
      ...get().settings,
      shell: { ...get().settings.shell, prompt },
    };
    set({ settings: newSettings });
    saveSettings(newSettings);
  },

  setTerminalFontSize: (size) => {
    const newSettings = {
      ...get().settings,
      terminal: { ...get().settings.terminal, fontSize: Math.max(8, Math.min(32, size)) },
    };
    set({ settings: newSettings });
    saveSettings(newSettings);
  },

  setTerminalFontFamily: (family) => {
    const newSettings = {
      ...get().settings,
      terminal: { ...get().settings.terminal, fontFamily: family },
    };
    set({ settings: newSettings });
    saveSettings(newSettings);
  },

  resetToDefault: () => {
    set({ settings: { ...DEFAULT_SETTINGS } });
    saveSettings(DEFAULT_SETTINGS);
  },
}));
