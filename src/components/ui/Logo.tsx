import { Layers3 } from 'lucide-react';
import { cn } from '@/lib/cn';

export function LogoMark({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <span className={cn('brand__mark', className)} aria-hidden="true">
      <Layers3 size={size} strokeWidth={2.2} />
    </span>
  );
}
