import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Database,
  MessageSquareText,
  Moon,
  Pencil,
  Plus,
  ScanText,
  Search,
  Settings2,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { AlertDialog, Button, Tooltip } from '@heroui/react';
import { LogoMark } from '@/components/ui/Logo';
import type { Conversation } from '@/types';
import { cn } from '@/lib/cn';
import { useChatStore } from '@/stores/chat';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';

const NAV_ITEMS = [
  { to: '/', label: '对话', icon: MessageSquareText, end: true },
  { to: '/library', label: '知识库', icon: Database, end: false },
  { to: '/chunks', label: '切片', icon: ScanText, end: false },
];

export function Sidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const sidebarOpen = useUiStore((state) => state.sidebarOpen);
  const closeSidebar = useUiStore((state) => state.closeSidebar);
  const openSettings = useUiStore((state) => state.openSettings);
  const conversations = useChatStore((state) => state.conversations);
  const activeId = useChatStore((state) => state.activeId);
  const selectConversation = useChatStore((state) => state.selectConversation);
  const createConversation = useChatStore((state) => state.createConversation);
  const deleteConversation = useChatStore((state) => state.deleteConversation);
  const renameConversation = useChatStore((state) => state.renameConversation);
  const theme = useSettingsStore((state) => state.settings.theme);
  const setTheme = useSettingsStore((state) => state.setTheme);
  const isStreaming = useChatStore((state) => state.isStreaming);
  const showToast = useUiStore((state) => state.showToast);
  const [pendingDelete, setPendingDelete] = useState<Conversation | null>(null);
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const renameGuard = useRef(false);

  const normalizedSearch = search.trim().toLowerCase();
  const filteredConversations = normalizedSearch
    ? conversations.filter((conversation) =>
        conversation.title.toLowerCase().includes(normalizedSearch),
      )
    : conversations;

  const startRename = (conversation: Conversation) => {
    renameGuard.current = false;
    setEditingId(conversation.id);
    setDraftTitle(conversation.title);
  };

  const commitRename = () => {
    if (renameGuard.current) {
      renameGuard.current = false;
      return;
    }
    if (!editingId) return;
    const id = editingId;
    const title = draftTitle.trim();
    setEditingId(null);
    if (title) void renameConversation(id, title.slice(0, 60));
  };

  const cancelRename = () => {
    renameGuard.current = true;
    setEditingId(null);
  };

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
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            aria-label="关闭导航"
            className="sidebar__close"
            onPress={closeSidebar}
          >
            <X size={18} />
          </Button>
        </div>

        <Button
          variant="primary"
          fullWidth
          className="new-chat"
          isDisabled={isStreaming}
          onPress={() => void startChat()}
        >
          <Plus size={16} strokeWidth={2.2} />
          新建对话
        </Button>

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
          {conversations.length ? (
            <div className="sidebar__search">
              <Search size={13} strokeWidth={2} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索会话"
                aria-label="搜索会话"
              />
            </div>
          ) : null}
          <div className="conversation-list">
            {filteredConversations.length ? (
              filteredConversations.map((conversation) =>
                conversation.id === editingId ? (
                  <form
                    key={conversation.id}
                    className="conversation-item conversation-item--editing"
                    onSubmit={(event) => {
                      event.preventDefault();
                      commitRename();
                    }}
                  >
                    <input
                      className="conversation-item__edit-input"
                      value={draftTitle}
                      maxLength={60}
                      autoFocus
                      aria-label="会话名称"
                      onChange={(event) => setDraftTitle(event.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          commitRename();
                        }
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          cancelRename();
                        }
                      }}
                    />
                  </form>
                ) : (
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
                    <Tooltip delay={500}>
                      <Tooltip.Trigger>
                        <Button
                          isIconOnly
                          size="sm"
                          variant="ghost"
                          className="conversation-item__rename"
                          aria-label={`重命名会话 ${conversation.title}`}
                          onPress={() => startRename(conversation)}
                        >
                          <Pencil size={12} />
                        </Button>
                      </Tooltip.Trigger>
                      <Tooltip.Content>重命名</Tooltip.Content>
                    </Tooltip>
                    <Tooltip delay={500}>
                      <Tooltip.Trigger>
                        <Button
                          isIconOnly
                          size="sm"
                          variant="ghost"
                          className="conversation-item__delete"
                          aria-label={`删除会话 ${conversation.title}`}
                          onPress={() => setPendingDelete(conversation)}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </Tooltip.Trigger>
                      <Tooltip.Content>删除会话</Tooltip.Content>
                    </Tooltip>
                  </div>
                ),
              )
            ) : (
              <p className="conversation-empty">
                {conversations.length ? '没有匹配的会话' : '尚无会话'}
              </p>
            )}
          </div>
        </section>

        <div className="sidebar__bottom">
          <Button
            variant="ghost"
            fullWidth
            className="sidebar-settings"
            onPress={openSettings}
          >
            <Settings2 size={16} strokeWidth={1.9} />
            设置
          </Button>
          <div className="sidebar__foot">
            <Tooltip delay={200}>
              <Tooltip.Trigger className="privacy-trigger">
                <span className="privacy-label" tabIndex={0}>
                  <ShieldCheck size={14} strokeWidth={1.9} />
                  数据本地保存
                </span>
              </Tooltip.Trigger>
              <Tooltip.Content className="privacy-tip">
                文档、切片与对话保存在本机浏览器；使用云端模型时，提问和检索到的资料片段会发送给所配置的服务商。
              </Tooltip.Content>
            </Tooltip>
            <Tooltip delay={300}>
              <Tooltip.Trigger>
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label={isDark ? '切换到浅色' : '切换到深色'}
                  onPress={() => void setTheme(isDark ? 'light' : 'dark')}
                >
                  {isDark ? <Sun size={16} /> : <Moon size={16} />}
                </Button>
              </Tooltip.Trigger>
              <Tooltip.Content>
                {isDark ? '切换到浅色' : '切换到深色'}
              </Tooltip.Content>
            </Tooltip>
          </div>
        </div>
      </aside>

      <AlertDialog>
        <AlertDialog.Backdrop
          isOpen={pendingDelete !== null}
          onOpenChange={(open) => {
            if (!open) setPendingDelete(null);
          }}
        >
          <AlertDialog.Container>
            <AlertDialog.Dialog className="confirm-dialog">
              <AlertDialog.CloseTrigger />
              <AlertDialog.Header>
                <AlertDialog.Icon status="danger" />
                <AlertDialog.Heading>删除这个会话？</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                <p>
                  <strong>{pendingDelete?.title}</strong>
                </p>
                <p>对话消息将从本机数据库中移除，无法恢复。</p>
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button slot="close" variant="tertiary">
                  取消
                </Button>
                <Button
                  slot="close"
                  variant="danger"
                  onPress={() => {
                    if (!pendingDelete) return;
                    void deleteConversation(pendingDelete.id);
                  }}
                >
                  删除
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </>
  );
}
