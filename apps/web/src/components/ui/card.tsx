import type { HTMLAttributes, RefObject } from 'react';
import { cn } from '@/lib/utils';

export function Card({
  className,
  ref,
  ...props
}: HTMLAttributes<HTMLDivElement> & { ref?: RefObject<HTMLDivElement | null> }) {
  return (
    <div
      ref={ref}
      className={cn('rounded-card border border-border bg-card shadow-1', className)}
      {...props}
    />
  );
}
