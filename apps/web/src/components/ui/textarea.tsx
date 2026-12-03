'use client';
import { useRef, type TextareaHTMLAttributes } from 'react';
import { useFocusOnOpen } from '@/lib/focus-on-open';
import { cn } from '@/lib/utils';

export function Textarea({
  className,
  invalid,
  focusOnOpen,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  invalid?: boolean;
  /** Click, then type: the cursor starts here when it shows, on a computer. See `lib/focus-on-open.ts`. */
  focusOnOpen?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useFocusOnOpen(ref, !!focusOnOpen);
  return (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        // 16 px on phones: iPhones zoom the page in on a field with smaller text.
        'min-h-[88px] w-full resize-y rounded-control border border-border-strong bg-card px-3 py-2.5 text-[15px] leading-[1.45] text-text placeholder:text-placeholder transition-[border-color,box-shadow] focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-ring disabled:bg-card-2 disabled:text-text-2 max-md:text-base',
        invalid && 'border-danger',
        className,
      )}
      {...props}
    />
  );
}
