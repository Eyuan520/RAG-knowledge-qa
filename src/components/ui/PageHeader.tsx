import type { ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { IconButton } from '@/components/ui/Button';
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
        <IconButton
          label="打开导航"
          className="page-header__menu mobile-only"
          onClick={openSidebar}
        >
          <Menu size={19} />
        </IconButton>
        <div className="page-header__titles">
          <h1 className="page-header__title">{title}</h1>
          {meta ? <div className="page-header__meta">{meta}</div> : null}
        </div>
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </header>
  );
}
