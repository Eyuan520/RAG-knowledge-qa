import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import { Button, Tooltip } from '@heroui/react';
import type { ChatMode } from '@/types';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';

interface ChatComposerProps {
  streaming: boolean;
  disabled?: boolean;
  mode: ChatMode;
  onSend: (value: string) => void;
  onStop: () => void;
  docsCount: number;
}

export function ChatComposer({
  streaming,
  disabled,
  mode,
  onSend,
  onStop,
  docsCount,
}: ChatComposerProps) {
  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const apiKey = useSettingsStore((state) => state.apiKey);
  const openSettings = useUiStore((state) => state.openSettings);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 176)}px`;
  }, [value]);

  useEffect(() => {
    if (window.matchMedia('(min-width: 901px)').matches) textareaRef.current?.focus();
  }, []);

  const submit = () => {
    const query = value.trim();
    if (!query || streaming || disabled) return;
    setValue('');
    onSend(query);
  };

  return (
    <div className="composer-wrap">
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <textarea
          ref={textareaRef}
          className="composer__input"
          rows={1}
          value={value}
          disabled={disabled}
          aria-label="问题"
          placeholder={docsCount ? `向 ${docsCount} 份资料提问` : '输入问题'}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              submit();
            }
          }}
        />
        {streaming ? (
          <Tooltip delay={300}>
            <Tooltip.Trigger>
              <Button
                isIconOnly
                size="sm"
                variant="danger-soft"
                aria-label="停止生成"
                className="composer__send"
                onPress={onStop}
              >
                <Square size={13} fill="currentColor" />
              </Button>
            </Tooltip.Trigger>
            <Tooltip.Content>停止生成</Tooltip.Content>
          </Tooltip>
        ) : (
          <Tooltip delay={300}>
            <Tooltip.Trigger>
              <Button
                isIconOnly
                size="sm"
                variant="primary"
                aria-label="发送"
                className="composer__send"
                isDisabled={!value.trim() || disabled}
                onPress={submit}
              >
                <ArrowUp size={17} strokeWidth={2.3} />
              </Button>
            </Tooltip.Trigger>
            <Tooltip.Content>发送</Tooltip.Content>
          </Tooltip>
        )}
      </form>
      <div className="composer-meta">
        {!apiKey ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="composer-meta__link"
              onPress={openSettings}
            >
              未配置生成模型
            </Button>
            <span>
              {mode === 'agent' ? '智能体当前仅返回检索摘录' : '当前返回检索摘录'}
            </span>
          </>
        ) : (
          <span className="composer-meta__ready">
            {docsCount ? `已连接 ${docsCount} 份资料` : '知识库为空'}
          </span>
        )}
      </div>
    </div>
  );
}
