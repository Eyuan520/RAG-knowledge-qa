import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Database,
  MessageSquareText,
  Moon,
  Plus,
  ScanText,
  Settings2,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/Button';
import { LogoMark } from '@/components/ui/Logo';
import { Modal } from '@/components/ui/Modal';
import type { Conversation } from '@/types';
import { cn } from '@/lib/cn';
import { useChatStore } from '@/stores/chat';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';

const NAV_ITEMS = [
  { to: '/', label: '对话', icon: MessageSquareText, end: true },
  { to: '/library', label: '知识库', icon: Database, end: false },
  { to: '/chunks', label: '切片', icon: ScanText, end: false },
  { to: '/settings', label: '设置', icon: Settings2, end: false },
];

export function Sidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const sidebarOpen = useUiStore((state) => state.sidebarOpen);
  const closeSidebar = useUiStore((state) => state.closeSidebar);
  const conversations = useChatStore((state) => state.conversations);
  const activeId = useChatStore((state) => state.activeId);
  const selectConversation = useChatStore((state) => state.selectConversation);
  const createConversation = useChatStore((state) => state.createConversation);
  const deleteConversation = useChatStore((state) => state.deleteConversation);
  const theme = useSettingsStore((state) => state.settings.theme);
  const setTheme = useSettingsStore((state) => state.setTheme);
  const isStreaming = useChatStore((state) => state.isStreaming);
  const showToast = useUiStore((state) => state.showToast);
  const [pendingDelete, setPendingDelete] = useState<Conversation | null>(null);

  useEffect(() => {
    closeSidebar();
  }, [location.pathname, closeSidebar]);

  const openChat = async (id: string) => {
    if (isStreaming && id !== activeId) {
      showToast('请先停止当前回答', 'error');
      return;
    }
    await selectConversation(id);
    if (location.pathname !== '/') navigate('/');
    closeSidebar();
  };

  const startChat = async () => {
    if (isStreaming) {
      showToast('请先停止当前回答', 'error');
      return;
    }
    await createConversation();
    if (location.pathname !== '/') navigate('/');
    closeSidebar();
  };

  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <>
      {sidebarOpen ? (
        <button
          type="button"
          className="sidebar-overlay"
          aria-label="关闭导航"
          onClick={closeSidebar}
        />
      ) : null}
      <aside className={cn('sidebar', sidebarOpen && 'is-open')}>
        <div className="sidebar__top">
          <NavLink to="/" className="brand" onClick={closeSidebar}>
            <LogoMark />
            <span className="brand__name">知栈</span>
          </NavLink>
          <IconButton label="关闭导航" className="sidebar__close" onClick={closeSidebar}>
            <X size={18} />
          </IconButton>
        </div>

        <button
          type="button"
          className="new-chat"
          onClick={() => void startChat()}
          disabled={isStreaming}
        >
          <Plus size={16} strokeWidth={2.2} />
          新建对话
        </button>

        <nav className="nav" aria-label="主导航">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => cn('nav__item', isActive && 'is-active')}
            >
              <Icon size={17} strokeWidth={1.9} />
              {label}
            </NavLink>
          ))}
        </nav>

        <section className="sidebar__section" aria-labelledby="recent-heading">
          <div className="sidebar__section-head" id="recent-heading">
            <span>会话</span>
            {conversations.length ? <span>{conversations.length}</span> : null}
          </div>
          <div className="conversation-list">
            {conversations.length ? (
              conversations.map((conversation) => (
                <div
                  key={conversation.id}
                  className={cn(
                    'conversation-item',
                    conversation.id === activeId && 'is-active',
                  )}
                >
                  <button
                    type="button"
                    className="conversation-item__title"
                    title={conversation.title}
                    onClick={() => void openChat(conversation.id)}
                  >
                    {conversation.title}
                  </button>
                  <button
                    type="button"
                    className="conversation-item__delete"
                    aria-label={`删除会话 ${conversation.title}`}
                    title="删除会话"
                    onClick={() => setPendingDelete(conversation)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            ) : (
              <p className="conversation-empty">尚无会话</p>
            )}
          </div>
        </section>

        <div className="sidebar__foot">
          <span className="privacy-label">
            <ShieldCheck size={14} strokeWidth={1.9} />
            数据仅存本机
          </span>
          <IconButton
            label={isDark ? '切换到浅色' : '切换到深色'}
            onClick={() => void setTheme(isDark ? 'light' : 'dark')}
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </IconButton>
        </div>
      </aside>

      <Modal
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        labelledBy="delete-conversation-title"
      >
        <div className="modal__head">
          <span className="modal__icon modal__icon--danger">
            <Trash2 size={17} />
          </span>
          <div>
            <h2 className="modal__title" id="delete-conversation-title">
              删除这个会话？
            </h2>
          </div>
        </div>
        <div className="modal__body">
          <strong>{pendingDelete?.title}</strong>
          <p>对话消息将从本机数据库中移除，无法恢复。</p>
        </div>
        <div className="modal__foot">
          <Button variant="ghost" onClick={() => setPendingDelete(null)}>
            取消
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (!pendingDelete) return;
              const id = pendingDelete.id;
              setPendingDelete(null);
              void deleteConversation(id);
            }}
          >
            删除
          </Button>
        </div>
      </Modal>
    </>
  );
}
