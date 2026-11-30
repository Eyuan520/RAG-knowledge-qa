import type { AppSettings } from '@/types';
import { loadStoredSettings, saveStoredSettings } from '@/lib/db';

export const DEFAULT_SETTINGS: AppSettings = {
  provider: 'openai',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-5.2',
  rememberKey: false,
  temperature: 0.2,
  topK: 5,
  embeddingModel: 'Xenova/bge-small-zh-v1.5',
  theme: 'system',
};

const API_KEY_STORAGE = 'zhizhan.api-key';
const THEME_STORAGE = 'zhizhan.theme';
const CLOUD_CONSENT_STORAGE = 'zhizhan.cloud-consent';

export function hasCloudConsent() {
  return localStorage.getItem(CLOUD_CONSENT_STORAGE) === '1';
}

export function grantCloudConsent() {
  localStorage.setItem(CLOUD_CONSENT_STORAGE, '1');
}

export function clearCloudConsent() {
  localStorage.removeItem(CLOUD_CONSENT_STORAGE);
}

export function applyTheme(theme: AppSettings['theme']) {
  const dark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#111513' : '#f4f4ef');
  localStorage.setItem(THEME_STORAGE, theme);
}

export function initialTheme() {
  const stored = localStorage.getItem(THEME_STORAGE);
  return stored === 'dark' || stored === 'light' || stored === 'system' ? stored : 'system';
}
