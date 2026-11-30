import { Plus, Settings2 } from 'lucide-react';
import { Button, Kbd } from '@heroui/react';
import { useNavigate } from 'react-router-dom';
import { LogoMark } from '@/components/ui/Logo';
import type { ChatMode } from '@/types';
import { useUiStore } from '@/stores/ui';

export function ChatEmpty({
  hasDocs,
  mode,
  hasModel,
}: {
  hasDocs: boolean;
  mode: ChatMode;
  hasModel: boolean;
}) {
  const navigate = useNavigate();
  const openSettings = useUiStore((state) => state.openSettings);
  const agentNeedsModel = mode === 'agent' && !hasModel;
  return (
    <div className="chat-empty">
      <div className="chat-empty__mark">
        <LogoMark size={21} />
      </div>
      <h2>{mode === 'agent' ? '交给 Agent' : '开始提问'}</h2>
      <p className="chat-empty__hint">
        {mode === 'agent'
          ? hasModel
            ? 'Agent 会拆解问题、调用工具，并给出可追溯的执行轨迹。'
            : '未配置生成模型：当前仅执行本地检索并返回资料摘录，无法调用工具。配置 API Key 后可启用完整智能体能力。'
          : hasDocs
            ? '基于知识库检索并引用原文，答案可追溯。'
            : '先添加一份资料，再开始基于知识库的问答。'}
      </p>
      {agentNeedsModel ? (
        <Button variant="outline" onPress={openSettings}>
          <Settings2 size={15} />
          配置生成模型
        </Button>
      ) : null}
      {hasDocs ? (
        <span className="chat-empty__hint-line">
          <Kbd>Enter</Kbd> 发送问题
          <Kbd>Shift</Kbd> + <Kbd>Enter</Kbd> 换行
        </span>
      ) : (
        <Button variant="primary" onPress={() => navigate('/library')}>
          <Plus size={15} />
          添加资料
        </Button>
      )}
    </div>
  );
}
