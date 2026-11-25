import { Component, lazy, Suspense, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AgentConfirmDialog } from '@/components/AgentConfirmDialog';
import { Sidebar } from '@/components/layout/Sidebar';
import { LogoMark } from '@/components/ui/Logo';
import { Toast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/Button';
import { applyTheme } from '@/lib/settings';
import { useChatStore } from '@/stores/chat';
import { useLibraryStore } from '@/stores/library';
import { useSettingsStore } from '@/stores/settings';

const ChatPage = lazy(() =>
  import('@/pages/ChatPage').then((module) => ({ default: module.ChatPage })),
);
const LibraryPage = lazy(() =>
  import('@/pages/LibraryPage').then((module) => ({ default: module.LibraryPage })),
);
const ChunkPage = lazy(() =>
  import('@/pages/ChunkPage').then((module) => ({ default: module.ChunkPage })),
);
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((module) => ({ default: module.SettingsPage })),
);

let bootstrapped = false;

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) console.error(error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="fatal-state">
          <LogoMark />
          <h1>页面遇到异常</h1>
          <p>{this.state.error.message}</p>
          <Button variant="primary" onClick={() => window.location.reload()}>
            重新加载
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

function PageFallback() {
  return (
    <div className="boot-fallback">
      <span className="spinner" />
    </div>
  );
}

export default function App() {
  const theme = useSettingsStore((state) => state.settings.theme);

  useEffect(() => {
    if (bootstrapped) return;
    bootstrapped = true;
    void useSettingsStore.getState().load();
    void useLibraryStore.getState().load();
    void useChatStore.getState().initialize();
  }, []);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => applyTheme('system');
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  return (
    <ErrorBoundary>
      <HashRouter>
        <div className="app-shell">
          <Sidebar />
          <main className="app-main">
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route path="/" element={<ChatPage />} />
                <Route path="/library" element={<LibraryPage />} />
                <Route path="/chunks" element={<ChunkPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </main>
          <Toast />
          <AgentConfirmDialog />
        </div>
      </HashRouter>
    </ErrorBoundary>
  );
}
