import { create } from 'zustand';
import type { AppSettings } from '@/types';
import { loadStoredSettings, saveStoredSettings } from '@/lib/db';
import {
  DEFAULT_SETTINGS,
  applyTheme,
  initialTheme,
} from '@/lib/settings';

const API_KEY_STORAGE = 'zhizhan.api-key';

interface SettingsState {
  settings: AppSettings;
  apiKey: string;
  loaded: boolean;
  load: () => Promise<void>;
  save: (settings: AppSettings, apiKey: string) => Promise<void>;
  setTheme: (theme: AppSettings['theme']) => Promise<void>;
  reset: () => void;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: {
    ...DEFAULT_SETTINGS,
    theme: initialTheme(),
  },
  apiKey: '',
  loaded: false,

  load: async () => {
    const stored = await loadStoredSettings();
    const settings = stored ?? { ...DEFAULT_SETTINGS, theme: initialTheme() };
    if (stored) applyTheme(stored.theme);
    const apiKey = settings.rememberKey
      ? localStorage.getItem(API_KEY_STORAGE) ?? ''
      : '';
    if (!settings.rememberKey) localStorage.removeItem(API_KEY_STORAGE);
    set({ settings, apiKey, loaded: true });
  },

  save: async (settings, apiKey) => {
    const sanitized: AppSettings = {
      ...settings,
      baseUrl: settings.baseUrl.trim(),
      model: settings.model.trim(),
      embeddingModel: settings.embeddingModel.trim(),
    };
    await saveStoredSettings(sanitized);
    if (sanitized.rememberKey && apiKey.trim()) {
      localStorage.setItem(API_KEY_STORAGE, apiKey.trim());
    } else {
      localStorage.removeItem(API_KEY_STORAGE);
    }
    applyTheme(sanitized.theme);
    set({
      settings: sanitized,
      apiKey: apiKey.trim(),
    });
  },

  setTheme: async (theme) => {
    const { settings, apiKey } = get();
    await get().save({ ...settings, theme }, apiKey);
  },

  reset: () => {
    localStorage.removeItem(API_KEY_STORAGE);
    set({
      settings: { ...DEFAULT_SETTINGS },
      apiKey: '',
      loaded: true,
    });
    applyTheme(DEFAULT_SETTINGS.theme);
  },
}));
