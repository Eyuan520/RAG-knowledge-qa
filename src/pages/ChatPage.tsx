import { useEffect, useMemo, useRef, useState } from 'react';
import { PanelRight } from 'lucide-react';
import {
  AlertDialog,
  Button,
  Spinner,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
} from '@heroui/react';
import type { ChatMessage } from '@/types';
import { ChatComposer } from '@/components/chat/ChatComposer';
import { ChatEmpty } from '@/components/chat/ChatEmpty';
import { ChatMessageItem } from '@/components/chat/ChatMessageItem';
import { CitationPanel } from '@/components/chat/CitationPanel';
import { PageHeader } from '@/components/ui/PageHeader';
import { cn } from '@/lib/cn';
import { providerById } from '@/lib/providers';
import { grantCloudConsent, hasCloudConsent } from '@/lib/settings';
import { useChatStore } from '@/stores/chat';
import { useLibraryStore } from '@/stores/library';
import { useSettingsStore } from '@/stores/settings';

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
  const retryMessage = useChatStore((state) => state.retryMessage);
  const stopStreaming = useChatStore((state) => state.stopStreaming);
  const setMode = useChatStore((state) => state.setMode);
  const docs = useLibraryStore((state) => state.docs);
  const apiKey = useSettingsStore((state) => state.apiKey);
  const settings = useSettingsStore((state) => state.settings);

  const messages = activeId
    ? messagesByConversation[activeId] ?? EMPTY_MESSAGES
    : EMPTY_MESSAGES;
  const conversation = conversations.find((item) => item.id === activeId);
  const mode = conversation?.mode ?? draftMode;
  const readyDocs = docs.filter((doc) => doc.status === 'ready');
  const providerLabel = providerById(settings.provider)?.label ?? settings.provider;

  const [panelOpen, setPanelOpen] = useState(false);
  const [panelMessageId, setPanelMessageId] = useState<string | null>(null);
  const [panelTab, setPanelTab] = useState<PanelTab>('citations');
  const [panelRef, setPanelRef] = useState<number | undefined>(undefined);
  const [consentOpen, setConsentOpen] = useState(false);
  const pendingQuery = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const requestSend = (query: string) => {
    stickToBottom.current = true;
    if (apiKey.trim() && !hasCloudConsent()) {
      pendingQuery.current = query;
      setConsentOpen(true);
      return;
    }
    void sendMessage(query);
  };

  const acceptConsent = () => {
    grantCloudConsent();
    setConsentOpen(false);
    const query = pendingQuery.current;
    pendingQuery.current = null;
    if (query) void sendMessage(query);
  };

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
            <ToggleButtonGroup
              size="sm"
              selectionMode="single"
              disallowEmptySelection
              aria-label="回答模式"
              selectedKeys={new Set([mode])}
              isDisabled={isStreaming}
              className="segmented-control"
              onSelectionChange={(keys) => {
                const [next] = Array.from(keys);
                if (next === 'rag' || next === 'agent') void setMode(next);
              }}
            >
              <ToggleButton id="rag">问答</ToggleButton>
              <ToggleButton id="agent">智能体</ToggleButton>
            </ToggleButtonGroup>
            {latestPanelAssistant ? (
              <Tooltip delay={300}>
                <Tooltip.Trigger>
                  <Button
                    isIconOnly
                    size="sm"
                    variant={panelOpen ? 'secondary' : 'outline'}
                    aria-label={panelOpen ? '关闭引用侧栏' : '打开引用与轨迹'}
                    onPress={togglePanel}
                  >
                    <PanelRight size={17} />
                  </Button>
                </Tooltip.Trigger>
                <Tooltip.Content>
                  {panelOpen ? '关闭引用侧栏' : '打开引用与轨迹'}
                </Tooltip.Content>
              </Tooltip>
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
                <Spinner size="lg" color="accent" />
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
                    onRetry={(messageId) => void retryMessage(messageId)}
                  />
                ))}
              </div>
            ) : (
              <ChatEmpty
                hasDocs={readyDocs.length > 0}
                mode={mode}
                hasModel={Boolean(apiKey.trim())}
              />
            )}
          </div>

          <ChatComposer
            key={activeId ?? 'new'}
            streaming={isStreaming}
            mode={mode}
            onSend={requestSend}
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

      <AlertDialog>
        <AlertDialog.Backdrop
          isOpen={consentOpen}
          onOpenChange={(open) => {
            if (!open) setConsentOpen(false);
          }}
        >
          <AlertDialog.Container>
            <AlertDialog.Dialog className="confirm-dialog">
              <AlertDialog.CloseTrigger />
              <AlertDialog.Header>
                <AlertDialog.Icon status="warning" />
                <AlertDialog.Heading>问题会发送给模型服务商</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                <p>文档、切片与对话记录只保存在本机浏览器。</p>
                <p>
                  使用云端模型回答时，你的问题和检索到的资料片段会发送给
                  <strong>{providerLabel}</strong>（{settings.model}）用于生成回答。
                </p>
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button
                  slot="close"
                  variant="tertiary"
                  onPress={() => {
                    pendingQuery.current = null;
                  }}
                >
                  取消
                </Button>
                <Button slot="close" variant="primary" onPress={acceptConsent}>
                  同意并继续
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </div>
  );
}
