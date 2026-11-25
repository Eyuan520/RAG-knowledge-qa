import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { useUiStore } from '@/stores/ui';

export function Toast() {
  const toast = useUiStore((state) => state.toast);
  if (!toast) return null;
  const Icon =
    toast.tone === 'error' ? AlertCircle : toast.tone === 'success' ? CheckCircle2 : Info;
  return (
    <div
      key={toast.id}
      className={`toast${toast.tone === 'error' ? ' toast--error' : ''}${
        toast.tone === 'success' ? ' toast--success' : ''
      }`}
      role={toast.tone === 'error' ? 'alert' : 'status'}
    >
      <Icon size={16} strokeWidth={2} />
      <span>{toast.message}</span>
    </div>
  );
}
