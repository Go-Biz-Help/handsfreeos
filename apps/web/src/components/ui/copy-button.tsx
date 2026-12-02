'use client';
import { COPY_WORDS, mapsHref } from '@hfos/core';
import { Check, Copy, MapPin } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { isMac } from '@/lib/keys';
import { cn } from '@/lib/utils';

/**
 * A small Copy beside a phone number, email or address (1 Dec 2026, from the owner's list of small comforts): one
 * click puts it on the clipboard and says so, with a tick for a moment. Shown on hover or focus on a computer, always
 * on a touch screen, where there's no hover.
 */
export function CopyButton({
  value,
  label,
  done,
  className,
  testId,
}: {
  value: string;
  /** What the button says to a screen reader and on hover, like "Copy phone number". */
  label: string;
  /** The toast, like "Phone number copied." */
  done: string;
  className?: string;
  testId?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          toast.success(done);
        } catch {
          toast.error(COPY_WORDS.failed);
        }
      }}
      title={label}
      aria-label={label}
      data-testid={testId}
      className={cn(
        'inline-flex h-6 w-6 flex-none items-center justify-center rounded-control text-text-3 transition-opacity hover:bg-card-3 hover:text-text focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
        'opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/copy:opacity-100',
        copied && '[@media(hover:hover)]:opacity-100',
        className,
      )}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-success-text" strokeWidth={2} />
      ) : (
        <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
      )}
    </button>
  );
}

/** Wraps a value and its CopyButton so hovering either shows the button. */
export function Copyable({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('group/copy inline-flex min-w-0 items-center gap-1', className)}>
      {children}
    </span>
  );
}

/** Which maps app opens: Apple Maps on Apple devices, Google Maps elsewhere. Asked once the page is in the browser. */
function useAppleMaps(): boolean {
  const [apple, setApple] = useState(false);
  useEffect(() => setApple(isMac()), []);
  return apple;
}

/** An address that opens in the maps app, in a new tab. */
export function MapLink({
  address,
  className,
  children,
  testId,
}: {
  address: string;
  className?: string;
  children?: ReactNode;
  testId?: string;
}) {
  const apple = useAppleMaps();
  return (
    <a
      href={mapsHref(address, apple)}
      target="_blank"
      rel="noopener noreferrer"
      title={COPY_WORDS.openMap}
      className={cn('hover:underline', className)}
      data-testid={testId}
    >
      {children ?? (
        <>
          <MapPin className="h-3.5 w-3.5 flex-none" strokeWidth={1.75} />
          {address}
        </>
      )}
    </a>
  );
}
