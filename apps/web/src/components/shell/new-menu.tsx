'use client';
import { NEW_WORDS, newThingsFor, type NewThing } from '@hfos/core';
import {
  CalendarPlus,
  ClipboardList,
  FilePlus2,
  FileText,
  MessageSquarePlus,
  Plus,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ShortcutKey } from '@/components/assistant/ask-button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useWorkspaceShell } from './workspace-shell';

/** `N` from the keyboard (keyboard-shortcuts.tsx) opens the menu through this. */
export const NEW_MENU_EVENT = 'hfos:new-menu';

const ICONS: Record<NewThing, LucideIcon> = {
  contact: UserPlus,
  message: MessageSquarePlus,
  task: ClipboardList,
  appointment: CalendarPlus,
  invoice: FilePlus2,
  estimate: FileText,
};

/** Where each is made: the page's own Add, opened from the address. */
function hrefOf(workspaceId: string, thing: NewThing): string {
  const w = `/app/w/${workspaceId}`;
  switch (thing) {
    case 'contact':
      // `tab` keeps Contacts from opening a remembered view first; the page opens Add a contact from `#add`.
      return `${w}/customers?tab=people#add=person`;
    case 'message':
      return `${w}/inbox?new=1`;
    case 'task':
      return `${w}/tasks#new`;
    case 'appointment':
      return `${w}/calendar?new=1`;
    case 'invoice':
      return `${w}/money/invoices/new`;
    case 'estimate':
      return `${w}/money/estimates/new`;
  }
}

/**
 * "+ New" under Ask HandsFreeOS in the side menu (1 Dec 2026, from the owner's list of small comforts): a contact,
 * message, task, appointment, invoice or estimate from any page, each only for who may make it. `N` opens it too.
 */
export function NewButton({ className }: { className?: string }) {
  const { workspaceId, permissions } = useWorkspaceShell();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const things = newThingsFor(permissions);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(NEW_MENU_EVENT, show);
    return () => window.removeEventListener(NEW_MENU_EVENT, show);
  }, []);

  function go(thing: NewThing) {
    const href = hrefOf(workspaceId, thing);
    const to = new URL(href, window.location.origin);
    const here = window.location;
    // Already on the page that makes it: only what's after `#` changes, so the page hears `hashchange`.
    const samePage =
      to.pathname === here.pathname &&
      (thing === 'contact'
        ? new URLSearchParams(here.search).get('tab') !== 'companies' &&
          !new URLSearchParams(here.search).get('kind')
        : to.search === here.search);
    if (samePage && to.hash) window.location.hash = to.hash;
    else router.push(href);
  }

  if (!workspaceId || things.length === 0) return null;
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-keyshortcuts="N"
          data-testid="new-menu"
          className={cn(
            'flex h-9 w-full items-center gap-[9px] whitespace-nowrap rounded-control border border-border bg-card pl-[9px] pr-2 text-left text-[13.5px] font-medium text-text-2 transition-colors hover:bg-card-2 hover:text-text data-[state=open]:bg-card-2 data-[state=open]:text-text',
            className,
          )}
        >
          <Plus className="h-[18px] w-[18px]" strokeWidth={1.75} />
          <span className="min-w-0 truncate">{NEW_WORDS.button}</span>
          <ShortcutKey className="ml-auto">N</ShortcutKey>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="right" aria-label={NEW_WORDS.label}>
        {things.map((t) => {
          const Icon = ICONS[t];
          return (
            <DropdownMenuItem key={t} onSelect={() => go(t)} data-testid={`new-${t}`}>
              <Icon className="h-4 w-4 text-text-2" strokeWidth={1.5} />
              {NEW_WORDS.things[t]}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
