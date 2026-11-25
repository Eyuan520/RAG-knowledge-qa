import { Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { LogoMark } from '@/components/ui/Logo';
import type { ChatMode } from '@/types';

export function ChatEmpty({
  hasDocs,
  mode,
}: {
  hasDocs: boolean;
  mode: ChatMode;
}) {
  const navigate = useNavigate();
  return (
    <div className="chat-empty">
      <div className="chat-empty__mark">
        <LogoMark size={21} />
      </div>
      <h2>{mode === 'agent' ? '交给 Agent' : '开始提问'}</h2>
      {!hasDocs ? (
        <Button variant="secondary" onClick={() => navigate('/library')}>
          <Plus size={15} />
          添加资料
        </Button>
      ) : null}
    </div>
  );
}
