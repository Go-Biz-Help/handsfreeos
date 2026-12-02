'use client';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import { useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu';
import { cn } from '@/lib/utils';

/**
 * Right-click and ⋯ menus on rows (1 Dec 2026, from the owner's list of small comforts): a customer or a conversation
 * in a list, with what can be done to it, without opening it first. One menu for the whole app (`RowMenuHost`, in the
 * workspace layout), opened where the mouse is or under the ⋯ pressed. Shift + right-click keeps the browser's own.
 */
export type RowMenuItem =
  | {
      readonly key: string;
      readonly label: string;
      readonly icon?: LucideIcon;
      readonly danger?: boolean;
      /** A link (opened as one, so ⌘-click and a new tab work); otherwise `onSelect`. */
      readonly href?: string;
      readonly newTab?: boolean;
      readonly onSelect?: () => void;
    }
  | 'separator';

interface Open {
  readonly x: number;
  readonly y: number;
  readonly items: readonly RowMenuItem[];
  /** Each opening its own menu, so a second right-click moves it. */
  readonly n: number;
}

let show: ((open: Omit<Open, 'n'>) => void) | null = null;

/** Opens the menu at a point on the screen. */
export function openRowMenu(at: { x: number; y: number }, items: readonly RowMenuItem[]): void {
  const shown = items.filter(
    (i, k) => i !== 'separator' || (k > 0 && items[k - 1] !== 'separator'),
  );
  if (shown.some((i) => i !== 'separator')) show?.({ ...at, items: shown });
}

/** A row's right-click: its menu where the mouse is. */
export const onRowContextMenu = (items: () => readonly RowMenuItem[]) => (e: ReactMouseEvent) => {
  if (e.shiftKey) return;
  e.preventDefault();
  openRowMenu({ x: e.clientX, y: e.clientY }, items());
};

/** The ⋯ on a row: the same menu, under it. */
export function RowMenuButton({
  items,
  label,
  className,
  testId,
}: {
  items: () => readonly RowMenuItem[];
  /** "Actions for Dana Smith". */
  label: string;
  className?: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="menu"
      title={label}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        openRowMenu({ x: r.left, y: r.bottom }, items());
      }}
      className={cn(
        'inline-flex h-8 w-8 flex-none items-center justify-center rounded-control text-text-3 hover:bg-card-3 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
        className,
      )}
      data-testid={testId}
    >
      <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={1.5} />
    </button>
  );
}

export function RowMenuHost() {
  const [open, setOpen] = useState<Open | null>(null);
  useEffect(() => {
    let n = 0;
    show = (o) => setOpen({ ...o, n: ++n });
    return () => {
      show = null;
    };
  }, []);
  if (!open) return null;
  return (
    <DropdownMenu key={open.n} open onOpenChange={(next) => !next && setOpen(null)} modal={false}>
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden
          className="pointer-events-none fixed h-0 w-0"
          style={{ left: open.x, top: open.y }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side="bottom"
        sideOffset={2}
        collisionPadding={8}
        onCloseAutoFocus={(e) => e.preventDefault()}
        data-testid="row-menu"
      >
        {open.items.map((item, i) => {
          if (item === 'separator') return <DropdownMenuSeparator key={`sep-${i}`} />;
          const Icon = item.icon;
          const inner = (
            <>
              {Icon ? <Icon className="h-4 w-4 text-text-2" strokeWidth={1.5} /> : null}
              {item.label}
            </>
          );
          return item.href ? (
            <DropdownMenuItem key={item.key} asChild danger={item.danger}>
              <a
                href={item.href}
                {...(item.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                data-testid={`row-menu-${item.key}`}
              >
                {inner}
              </a>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              key={item.key}
              danger={item.danger}
              onSelect={item.onSelect}
              data-testid={`row-menu-${item.key}`}
            >
              {inner}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
