import { create } from 'zustand';
import { uid } from '@/lib/utils';

export type ToastTone = 'neutral' | 'success' | 'error';

export interface Toast {
  id: string;
  message: string;
  tone: ToastTone;
}

interface UiState {
  sidebarOpen: boolean;
  toast: Toast | null;
  openSidebar: () => void;
  closeSidebar: () => void;
  showToast: (message: string, tone?: ToastTone) => void;
  clearToast: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useUiStore = create<UiState>((set) => ({
  sidebarOpen: false,
  toast: null,
  openSidebar: () => set({ sidebarOpen: true }),
  closeSidebar: () => set({ sidebarOpen: false }),
  showToast: (message, tone = 'neutral') => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: { id: uid('toast'), message, tone } });
    toastTimer = setTimeout(() => set({ toast: null }), 3200);
  },
  clearToast: () => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: null });
  },
}));
