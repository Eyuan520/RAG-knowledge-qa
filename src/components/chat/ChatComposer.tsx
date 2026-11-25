import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import { Link } from 'react-router-dom';
import { IconButton } from '@/components/ui/Button';
import { useSettingsStore } from '@/stores/settings';

interface ChatComposerProps {
  streaming: boolean;
  disabled?: boolean;
  onSend: (value: string) => void;
  onStop: () => void;
  docsCount: number;
}

export function ChatComposer({
  streaming,
  disabled,
  onSend,
  onStop,
  docsCount,
}: ChatComposerProps) {
  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const apiKey = useSettingsStore((state) => state.apiKey);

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
          <IconButton label="停止生成" className="composer__send composer__send--stop" onClick={onStop}>
            <Square size={13} fill="currentColor" />
          </IconButton>
        ) : (
          <IconButton
            label="发送"
            className="composer__send"
            disabled={!value.trim() || disabled}
            onClick={submit}
          >
            <ArrowUp size={17} strokeWidth={2.3} />
          </IconButton>
        )}
      </form>
      {!apiKey ? (
        <div className="composer-meta">
          <Link to="/settings">未配置生成模型</Link>
          <span>当前返回检索摘录</span>
        </div>
      ) : null}
    </div>
  );
}
