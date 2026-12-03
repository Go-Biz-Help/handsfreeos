'use client';
/**
 * The editor's right side (docs/designstudio.md, "The editor"): one panel, with two tabs along its top where a design
 * can move. Look is what's picked, or the page: its size, its place and its colors (./props.tsx). Motion is how it
 * moves when the design plays, and with nothing picked the page's own motion and the design's sound
 * (./motion-panel.tsx). The tab stays as the person left it while they pick other things, so one thing after another
 * can be given its motion. Where the API reached keeps no motion there are no tabs, and the panel is Look.
 */
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { Brush, Clapperboard, type LucideIcon } from 'lucide-react';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const W = DESIGN_WORDS.editor.side;

export const SIDE_TABS = ['look', 'motion'] as const;
export type SideTab = (typeof SIDE_TABS)[number];

const TAB_ICONS: Readonly<Record<SideTab, LucideIcon>> = { look: Brush, motion: Clapperboard };
const TAB_SAYS: Readonly<Record<SideTab, string>> = { look: W.lookSays, motion: W.motionSays };

const side = 'flex w-[272px] flex-none flex-col border-l border-border bg-card';

export function SidePanel({
  tab,
  onTab,
  look,
  motion,
}: {
  /** The tab that's showing. */
  tab: SideTab;
  onTab: (tab: SideTab) => void;
  /** What's picked and what can be changed about it (./props.tsx): it scrolls on its own. */
  look: ReactNode;
  /**
   * Motion's panel (./motion-panel.tsx), made by the editor, which knows the page and what's picked. Null where
   * the API reached keeps no motion (see `motion` on `design.design.get`): there are no tabs then.
   */
  motion: ReactNode | null;
}) {
  const tabs = useRef<HTMLDivElement>(null);
  if (motion === null)
    return (
      <aside className={side} aria-label={W.label} data-testid="design-side">
        {look}
      </aside>
    );
  // As tabs go: the arrow keys, Home and End go from one to the other, and Tab goes on into the panel.
  const onKey = (e: KeyboardEvent) => {
    const at = SIDE_TABS.indexOf(tab);
    const to =
      e.key === 'ArrowRight' || e.key === 'ArrowLeft'
        ? SIDE_TABS[(at + 1) % SIDE_TABS.length]!
        : e.key === 'Home'
          ? SIDE_TABS[0]
          : e.key === 'End'
            ? SIDE_TABS[SIDE_TABS.length - 1]!
            : null;
    if (!to) return;
    e.preventDefault();
    onTab(to);
    tabs.current?.querySelector<HTMLElement>(`[data-tab="${to}"]`)?.focus();
  };
  return (
    <aside className={side} aria-label={W.label} data-testid="design-side">
      <div
        ref={tabs}
        role="tablist"
        aria-label={W.tabs}
        className="flex flex-none border-b border-border px-2"
        onKeyDown={onKey}
        data-testid="design-side-tabs"
      >
        {SIDE_TABS.map((key) => {
          const Icon = TAB_ICONS[key];
          const on = key === tab;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              id={`design-side-tab-${key}`}
              aria-selected={on}
              // Only the tab that's showing has a panel on the page to name.
              aria-controls={on ? `design-side-panel-${key}` : undefined}
              tabIndex={on ? 0 : -1}
              title={TAB_SAYS[key]}
              onClick={() => onTab(key)}
              className={cn(
                '-mb-px flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-b-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring',
                on
                  ? 'border-accent text-accent-text'
                  : 'border-transparent text-text-2 hover:text-text',
              )}
              data-tab={key}
              data-testid={`design-side-${key}`}
            >
              <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              {W[key]}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`design-side-panel-${tab}`}
        aria-labelledby={`design-side-tab-${tab}`}
        className="flex min-h-0 flex-1 flex-col"
        data-testid={`design-side-panel-${tab}`}
      >
        {tab === 'motion' ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{motion}</div>
        ) : (
          look
        )}
      </div>
    </aside>
  );
}
