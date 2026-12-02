'use client';
/**
 * The menu a right-click on the page opens (docs/designstudio.md, "The right-click menu"): what can be done with
 * what's picked, where the pointer is. Group and Lock are one click away from the things themselves; on a locked
 * thing it's Unlock; on empty paper it's Pick everything, and Paste once something was copied with Ctrl or ⌘ C. It
 * does nothing the right-hand panel and the keys don't: it's a shorter way to the same changes.
 */
import { ORDERS, type Order } from '@hfos/core/addons/design/things';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import {
  ArrowDown,
  ArrowUp,
  BoxSelect,
  BringToFront,
  ClipboardPaste,
  Copy,
  Group,
  Lock,
  LockOpen,
  SendToBack,
  Trash2,
  Ungroup,
  type LucideIcon,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const W = DESIGN_WORDS.editor;
const P = W.panel;

const ORDER_ICONS: Readonly<Record<Order, LucideIcon>> = {
  front: BringToFront,
  forward: ArrowUp,
  back: ArrowDown,
  toBack: SendToBack,
};
const ORDER_WORDS: Readonly<Record<Order, string>> = {
  front: P.front,
  forward: P.forward,
  back: P.back,
  toBack: P.toBack,
};

export interface PageMenuActions {
  copy(): void;
  remove(): void;
  group(): void;
  ungroup(): void;
  readonly canGroup: boolean;
  readonly canUngroup: boolean;
  /** Locks everything picked, or unlocks it. */
  lock(locked: boolean): void;
  order(how: Order): void;
  canOrder(how: Order): boolean;
  paste(): void;
  readonly canPaste: boolean;
  pickAll(): void;
}

export function PageMenu({
  at,
  picked,
  locked,
  onClose,
  actions,
}: {
  /** Where it opens, on screen; null while it's shut. */
  at: { readonly x: number; readonly y: number } | null;
  /** How many things are picked. */
  picked: number;
  /** Whether everything picked is locked. */
  locked: boolean;
  onClose: () => void;
  actions: PageMenuActions;
}) {
  return (
    <DropdownMenu open={!!at} onOpenChange={(open) => !open && onClose()} modal={false}>
      {/* Nothing to see or press: only where the menu opens from. */}
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden
          tabIndex={-1}
          className="pointer-events-none fixed h-0 w-0"
          style={{ left: at?.x ?? 0, top: at?.y ?? 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={2}
        aria-label={W.menu.label}
        // The page gets the keys back, not the spot the menu opened from.
        onCloseAutoFocus={(e) => e.preventDefault()}
        data-testid="design-page-menu"
      >
        {picked === 0 ? (
          <>
            <DropdownMenuItem onSelect={actions.pickAll} data-testid="design-page-menu-pick-all">
              <BoxSelect className="h-4 w-4" aria-hidden />
              {W.menu.pickAll}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!actions.canPaste}
              onSelect={actions.paste}
              data-testid="design-page-menu-paste"
            >
              <ClipboardPaste className="h-4 w-4" aria-hidden />
              {W.menu.paste}
            </DropdownMenuItem>
          </>
        ) : locked ? (
          <>
            <DropdownMenuItem
              onSelect={() => actions.lock(false)}
              data-testid="design-page-menu-unlock"
            >
              <LockOpen className="h-4 w-4" aria-hidden />
              {P.unlock}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={actions.copy} data-testid="design-page-menu-copy">
              <Copy className="h-4 w-4" aria-hidden />
              {P.copy}
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuItem onSelect={actions.copy} data-testid="design-page-menu-copy">
              <Copy className="h-4 w-4" aria-hidden />
              {P.copy}
            </DropdownMenuItem>
            {actions.canGroup ? (
              <DropdownMenuItem onSelect={actions.group} data-testid="design-page-menu-group">
                <Group className="h-4 w-4" aria-hidden />
                {P.group}
              </DropdownMenuItem>
            ) : null}
            {actions.canUngroup ? (
              <DropdownMenuItem onSelect={actions.ungroup} data-testid="design-page-menu-ungroup">
                <Ungroup className="h-4 w-4" aria-hidden />
                {P.ungroup}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem
              onSelect={() => actions.lock(true)}
              data-testid="design-page-menu-lock"
            >
              <Lock className="h-4 w-4" aria-hidden />
              {P.lock}
            </DropdownMenuItem>
            {picked === 1 ? (
              <>
                <DropdownMenuSeparator />
                {ORDERS.map((how) => {
                  const Icon = ORDER_ICONS[how];
                  return (
                    <DropdownMenuItem
                      key={how}
                      disabled={!actions.canOrder(how)}
                      onSelect={() => actions.order(how)}
                      data-testid={`design-page-menu-order-${how}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                      {ORDER_WORDS[how]}
                    </DropdownMenuItem>
                  );
                })}
              </>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              danger
              onSelect={actions.remove}
              data-testid="design-page-menu-remove"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
              {P.remove}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
