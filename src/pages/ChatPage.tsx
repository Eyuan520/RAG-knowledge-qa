import { useEffect, useMemo, useRef, useState } from 'react';
import { PanelRight } from 'lucide-react';
import type { ChatMessage } from '@/types';
import { ChatComposer } from '@/components/chat/ChatComposer';
import { ChatEmpty } from '@/components/chat/ChatEmpty';
import { ChatMessageItem } from '@/components/chat/ChatMessageItem';
import { CitationPanel } from '@/components/chat/CitationPanel';
import { IconButton } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { Segmented } from '@/components/ui/Segmented';
import { cn } from '@/lib/cn';
import { useChatStore } from '@/stores/chat';
import { useLibraryStore } from '@/stores/library';

type PanelTab = 'citations' | 'trace';
const EMPTY_MESSAGES: ChatMessage[] = [];

export function ChatPage() {
  const conversations = useChatStore((state) => state.conversations);
  const activeId = useChatStore((state) => state.activeId);
  const messagesByConversation = useChatStore((state) => state.messagesByConversation);
  const messagesLoading = useChatStore((state) => state.messagesLoading);
  const draftMode = useChatStore((state) => state.draftMode);
  const isStreaming = useChatStore((state) => state.isStreaming);
  const sendMessage = useChatStore((state) => state.sendMessage);
  const stopStreaming = useChatStore((state) => state.stopStreaming);
  const setMode = useChatStore((state) => state.setMode);
  const docs = useLibraryStore((state) => state.docs);

  const messages = activeId
    ? messagesByConversation[activeId] ?? EMPTY_MESSAGES
    : EMPTY_MESSAGES;
  const conversation = conversations.find((item) => item.id === activeId);
  const mode = conversation?.mode ?? draftMode;
  const readyDocs = docs.filter((doc) => doc.status === 'ready');

  const [panelOpen, setPanelOpen] = useState(false);
  const [panelMessageId, setPanelMessageId] = useState<string | null>(null);
  const [panelTab, setPanelTab] = useState<PanelTab>('citations');
  const [panelRef, setPanelRef] = useState<number | undefined>(undefined);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const latestPanelAssistant = useMemo(
    () =>
      [...messages]
        .reverse()
        .find(
          (message) =>
            message.role === 'assistant' &&
            (message.citations.length > 0 || message.toolCalls.length > 0),
        ) ?? null,
    [messages],
  );

  const panelMessage =
    messages.find((message) => message.id === panelMessageId) ?? latestPanelAssistant;

  const panelQuery = useMemo(() => {
    if (!panelMessage) return '';
    const index = messages.findIndex((message) => message.id === panelMessage.id);
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      if (messages[cursor].role === 'user') return messages[cursor].content;
    }
    return '';
  }, [messages, panelMessage]);

  const lastMessage = messages.at(-1);
  const lastContent = lastMessage?.content.length ?? 0;
  const lastSteps = lastMessage?.toolCalls.length ?? 0;

  useEffect(() => {
    setPanelOpen(false);
    setPanelMessageId(null);
    setPanelRef(undefined);
    stickToBottom.current = true;
  }, [activeId]);

  useEffect(() => {
    if (panelOpen && !panelMessage) setPanelOpen(false);
  }, [panelOpen, panelMessage]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || !stickToBottom.current) return;
    scroller.scrollTop = scroller.scrollHeight;
  }, [activeId, messages.length, lastContent, lastSteps]);

  useEffect(() => {
    if (!panelOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanelOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [panelOpen]);

  const openPanel = (messageId: string, tab: PanelTab, ref?: number) => {
    setPanelMessageId(messageId);
    setPanelTab(tab);
    setPanelRef(ref);
    setPanelOpen(true);
  };

  const togglePanel = () => {
    if (panelOpen) {
      setPanelOpen(false);
      return;
    }
    if (latestPanelAssistant) {
      setPanelRef(undefined);
      setPanelTab('citations');
      setPanelMessageId(latestPanelAssistant.id);
      setPanelOpen(true);
    }
  };

  return (
    <div className="page chat-page">
      <PageHeader
        title={conversation?.title ?? '新对话'}
        meta={
          <span>
            {readyDocs.length ? `${readyDocs.length} 份资料可检索` : '知识库为空'}
          </span>
        }
        actions={
          <>
            <Segmented
              label="回答模式"
              value={mode}
              disabled={isStreaming}
              options={[
                { value: 'rag', label: '问答' },
                { value: 'agent', label: '智能体' },
              ]}
              onChange={(value) => void setMode(value)}
            />
            {latestPanelAssistant ? (
              <IconButton
                label={panelOpen ? '关闭引用侧栏' : '打开引用与轨迹'}
                variant="outlined"
                active={panelOpen}
                onClick={togglePanel}
              >
                <PanelRight size={17} />
              </IconButton>
            ) : null}
          </>
        }
      />

      <div className={cn('chat-layout', panelOpen && 'is-panel-open')}>
        <section className="chat-main">
          <div
            ref={scrollRef}
            className="chat-scroll"
            onScroll={(event) => {
              const element = event.currentTarget;
              stickToBottom.current =
                element.scrollHeight - element.scrollTop - element.clientHeight < 96;
            }}
          >
            {messagesLoading ? (
              <div className="chat-loading">
                <span className="spinner" />
              </div>
            ) : messages.length ? (
              <div className="chat-thread">
                {messages.map((message) => (
                  <ChatMessageItem
                    key={message.id}
                    message={message}
                    onCitation={(messageId, ref) =>
                      openPanel(messageId, 'citations', ref)
                    }
                    onOpenSources={(messageId) => openPanel(messageId, 'citations')}
                    onOpenTrace={(messageId) => openPanel(messageId, 'trace')}
                  />
                ))}
              </div>
            ) : (
              <ChatEmpty hasDocs={readyDocs.length > 0} mode={mode} />
            )}
          </div>

          <ChatComposer
            key={activeId ?? 'new'}
            streaming={isStreaming}
            onSend={(query) => {
              stickToBottom.current = true;
              void sendMessage(query);
            }}
            onStop={stopStreaming}
            docsCount={readyDocs.length}
          />
        </section>

        {panelOpen && panelMessage ? (
          <>
            <button
              type="button"
              className="panel-backdrop"
              aria-label="关闭引用侧栏"
              onClick={() => setPanelOpen(false)}
            />
            <CitationPanel
              message={panelMessage}
              query={panelQuery}
              initialTab={panelTab}
              initialRef={panelRef}
              onClose={() => setPanelOpen(false)}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}
