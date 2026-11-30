import { create } from 'zustand';
import { toast } from '@heroui/react';

export type ToastTone = 'neutral' | 'success' | 'error';

interface UiState {
  sidebarOpen: boolean;
  settingsOpen: boolean;
  openSidebar: () => void;
  closeSidebar: () => void;
  openSettings: () => void;
  closeSettings: () => void;
  showToast: (message: string, tone?: ToastTone) => void;
}

export const useUiStore = create<UiState>((set) => ({
  sidebarOpen: false,
  settingsOpen: false,
  openSidebar: () => set({ sidebarOpen: true }),
  closeSidebar: () => set({ sidebarOpen: false }),
  openSettings: () => set({ settingsOpen: true, sidebarOpen: false }),
  closeSettings: () => set({ settingsOpen: false }),
  showToast: (message, tone = 'neutral') => {
    if (tone === 'error') toast.danger(message);
    else if (tone === 'success') toast.success(message);
    else toast(message);
  },
}));
