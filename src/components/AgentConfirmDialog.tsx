import { AlertDialog, Button } from '@heroui/react';
import { useChatStore } from '@/stores/chat';

export function AgentConfirmDialog() {
  const pending = useChatStore((state) => state.pendingConfirmation);
  const resolveConfirmation = useChatStore((state) => state.resolveConfirmation);

  return (
    <AlertDialog>
      <AlertDialog.Backdrop
        isOpen={pending !== null}
        onOpenChange={(open) => {
          if (!open) resolveConfirmation(false);
        }}
      >
        <AlertDialog.Container>
          <AlertDialog.Dialog className="confirm-dialog">
            <AlertDialog.CloseTrigger />
            <AlertDialog.Header>
              <AlertDialog.Icon status="warning" />
              <AlertDialog.Heading>
                {pending?.request.label ?? '允许本次操作？'}
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>Agent 请求执行以下操作：</p>
              <p className="mono modal__detail">{pending?.request.detail}</p>
              <p>仅批准这一次，完成后会继续生成回答。</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button
                slot="close"
                variant="tertiary"
                onPress={() => resolveConfirmation(false)}
              >
                拒绝
              </Button>
              <Button
                slot="close"
                variant="primary"
                onPress={() => resolveConfirmation(true)}
              >
                允许一次
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
}
