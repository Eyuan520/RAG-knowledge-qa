import type { ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { Button } from '@heroui/react';
import { useUiStore } from '@/stores/ui';

interface PageHeaderProps {
  title: string;
  meta?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, meta, actions }: PageHeaderProps) {
  const openSidebar = useUiStore((state) => state.openSidebar);
  return (
    <header className="page-header">
      <div className="page-header__left">
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          aria-label="打开导航"
          className="page-header__menu mobile-only"
          onPress={openSidebar}
        >
          <Menu size={19} />
        </Button>
        <div className="page-header__titles">
          <h1 className="page-header__title">{title}</h1>
          {meta ? <div className="page-header__meta">{meta}</div> : null}
        </div>
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </header>
  );
}
