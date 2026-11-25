import { ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useChatStore } from '@/stores/chat';

export function AgentConfirmDialog() {
  const pending = useChatStore((state) => state.pendingConfirmation);
  const resolveConfirmation = useChatStore((state) => state.resolveConfirmation);

  return (
    <Modal
      open={pending !== null}
      onClose={() => resolveConfirmation(false)}
      labelledBy="agent-confirm-title"
    >
      <div className="modal__head">
        <span className="modal__icon modal__icon--warning">
          <ShieldAlert size={18} />
        </span>
        <div>
          <h2 className="modal__title" id="agent-confirm-title">
            {pending?.request.label ?? '允许本次操作？'}
          </h2>
        </div>
      </div>
      <div className="modal__body">
        <p>Agent 请求执行以下操作：</p>
        <p className="mono modal__detail">{pending?.request.detail}</p>
        <p className="modal__paragraph">仅批准这一次，完成后会继续生成回答。</p>
      </div>
      <div className="modal__foot">
        <Button variant="ghost" onClick={() => resolveConfirmation(false)}>
          拒绝
        </Button>
        <Button variant="primary" onClick={() => resolveConfirmation(true)}>
          允许一次
        </Button>
      </div>
    </Modal>
  );
}
