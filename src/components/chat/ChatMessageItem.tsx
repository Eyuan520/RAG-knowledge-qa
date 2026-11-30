import {
  AlertCircle,
  BookOpen,
  Copy,
  ListTree,
  Octagon,
  RefreshCw,
} from 'lucide-react';
import { Button, Chip, Spinner, Tooltip } from '@heroui/react';
import type { ChatMessage } from '@/types';
import { LogoMark } from '@/components/ui/Logo';
import { Markdown } from '@/components/ui/Markdown';
import { useUiStore } from '@/stores/ui';

const PHASE_LABEL: Record<NonNullable<ChatMessage['phase']>, string> = {
  retrieving: '正在检索本地资料',
  thinking: '正在思考',
  tools: '正在执行工具',
  writing: '正在生成',
};

interface ChatMessageItemProps {
  message: ChatMessage;
  onCitation: (messageId: string, ref: number) => void;
  onOpenSources: (messageId: string) => void;
  onOpenTrace: (messageId: string) => void;
  onRetry: (messageId: string) => void;
}

export function ChatMessageItem({
  message,
  onCitation,
  onOpenSources,
  onOpenTrace,
  onRetry,
}: ChatMessageItemProps) {
  const showToast = useUiStore((state) => state.showToast);

  if (message.role === 'user') {
    return (
      <article className="message message--user">
        <div className="message__user-bubble">{message.content}</div>
      </article>
    );
  }

  const toolCount = message.toolCalls.filter((step) => step.kind === 'tool').length;
  const isWaiting =
    message.status === 'streaming' &&
    (!message.content.trim() || message.phase === 'retrieving' || message.phase === 'thinking');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      showToast('已复制回答', 'success');
    } catch {
      showToast('复制失败，请手动选择文本', 'error');
    }
  };

  return (
    <article
      className={`message message--assistant${
        message.status === 'error' ? ' message--error' : ''
      }`}
    >
      <div className="assistant-mark" aria-hidden="true">
        <LogoMark size={13} />
      </div>
      <div className="message__body">
        {isWaiting ? (
          <div className="message__phase">
            <Spinner size="sm" color="accent" />
            {PHASE_LABEL[message.phase ?? 'writing']}
          </div>
        ) : (
          <div
            className="message__content"
            onClick={(event) => {
              const target = (event.target as HTMLElement).closest<HTMLElement>(
                '[data-citation]',
              );
              if (!target) return;
              const ref = Number(target.dataset.citation);
              if (Number.isFinite(ref) && ref > 0) onCitation(message.id, ref);
            }}
          >
            <Markdown content={message.content} />
            {message.status === 'streaming' ? (
              <span className="typing-caret" aria-hidden="true" />
            ) : null}
          </div>
        )}

        {message.status === 'stopped' ? (
          <div className="message__state">
            <Chip size="sm" variant="soft" color="default">
              <Octagon size={11} />
              已停止
            </Chip>
          </div>
        ) : null}
        {message.status === 'error' ? (
          <div className="message__state">
            <Chip size="sm" variant="soft" color="danger">
              <AlertCircle size={11} />
              生成失败
            </Chip>
            <Button
              size="sm"
              variant="danger-soft"
              className="message__retry"
              onPress={() => onRetry(message.id)}
            >
              <RefreshCw size={11} />
              重试
            </Button>
          </div>
        ) : null}

        {message.status !== 'streaming' && message.content.trim() ? (
          <div className="message-actions">
            {message.citations.length ? (
              <Button
                size="sm"
                variant="ghost"
                className="message-action"
                onPress={() => onOpenSources(message.id)}
              >
                <BookOpen size={13} />
                {message.citations.length} 个来源
              </Button>
            ) : null}
            {toolCount ? (
              <Button
                size="sm"
                variant="ghost"
                className="message-action"
                onPress={() => onOpenTrace(message.id)}
              >
                <ListTree size={13} />
                {toolCount} 步工具
              </Button>
            ) : null}
            <Tooltip delay={300}>
              <Tooltip.Trigger>
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  className="message-action-icon"
                  aria-label="复制回答"
                  onPress={() => void copy()}
                >
                  <Copy size={13} />
                </Button>
              </Tooltip.Trigger>
              <Tooltip.Content>复制回答</Tooltip.Content>
            </Tooltip>
          </div>
        ) : null}
      </div>
    </article>
  );
}
