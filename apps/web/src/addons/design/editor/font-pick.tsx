'use client';
/**
 * The font list (docs/designstudio.md, "Trying a font"): every font written in its own letters. Resting the pointer
 * on one, or arrowing to it, shows the picked words on the page in it; moving off puts them back. Nothing is changed,
 * saved or added to Undo until one is clicked. The brand kit's fonts come first, and typing in the box finds one by
 * name.
 */
import * as Popover from '@radix-ui/react-popover';
import { DESIGN_FONTS } from '@hfos/core/addons/design/doc';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { focusMainField } from '@/lib/focus-on-open';
import { cn } from '@/lib/utils';
import { fontsReady } from './fonts';

const P = DESIGN_WORDS.editor.panel;

const faceOf = (font: string) => ({ fontFamily: `"${font}", system-ui, sans-serif` });

export function FontPick({
  id,
  value,
  brandFont,
  headingFont,
  onTry,
  onPick,
}: {
  /** The label's `htmlFor`. */
  id: string;
  /** The font the words are in. */
  value: string;
  brandFont?: string | null | undefined;
  headingFont?: string | null | undefined;
  /** Shows the words in a font without changing them; null puts them back. */
  onTry: (font: string | null) => void;
  /** Sets the words in a font for good. */
  onPick: (font: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  /** The font the pointer or the arrow keys rest on. */
  const [at, setAt] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);

  // The kit's own first, then the list; a font from somewhere else (Match my website's) is kept at the end.
  const fonts = useMemo(() => {
    const tags = new Map<string, string>();
    if (brandFont) tags.set(brandFont, P.brandFont);
    if (headingFont && headingFont !== brandFont) tags.set(headingFont, P.headingFont);
    const names = [...tags.keys(), ...DESIGN_FONTS.filter((f) => !tags.has(f))];
    if (!names.includes(value)) names.push(value);
    return names.map((name) => ({ name, tag: tags.get(name) }));
  }, [brandFont, headingFont, value]);
  const needle = q.trim().toLowerCase();
  const shown = needle ? fonts.filter((f) => f.name.toLowerCase().includes(needle)) : fonts;

  // Their letters are asked for when the list opens, not with the editor: most visits never open it.
  const [, setArrived] = useState(0);
  useEffect(() => {
    if (!open) return;
    let on = true;
    void fontsReady(fonts.map((f) => ({ font: f.name, weight: 400, italic: false }))).then(
      () => on && setArrived((n) => n + 1),
    );
    return () => {
      on = false;
    };
  }, [open, fonts]);

  const rest = (font: string | null) => {
    setAt(font);
    onTry(font);
  };
  const shut = () => {
    setOpen(false);
    setQ('');
    rest(null);
  };
  const pick = (font: string) => {
    shut();
    if (font !== value) onPick(font);
  };
  /** Arrowing through the list tries each font, as resting the pointer on it does. */
  const step = (by: 1 | -1) => {
    if (!shown.length) return;
    const now = shown.findIndex((f) => f.name === at);
    const next =
      shown[now < 0 ? (by > 0 ? 0 : shown.length - 1) : (now + by + shown.length) % shown.length]!;
    rest(next.name);
    list.current
      ?.querySelector<HTMLElement>(`[data-font="${next.name}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <Popover.Root open={open} onOpenChange={(o) => (o ? setOpen(true) : shut())}>
      <Popover.Trigger asChild>
        <button
          id={id}
          type="button"
          className="flex h-8 w-full min-w-0 items-center justify-between gap-2 rounded-control border border-border-strong bg-card px-2 text-left text-[13px] text-text focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-ring"
          data-font={value}
          data-testid="design-font"
        >
          <span className="truncate" style={faceOf(value)}>
            {value}
          </span>
          <ChevronDown className="h-3.5 w-3.5 flex-none text-text-3" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          collisionPadding={12}
          onOpenAutoFocus={focusMainField}
          className="z-[60] w-[var(--radix-popover-trigger-width)] min-w-[220px] rounded-menu border border-border bg-card p-1.5 shadow-2 focus:outline-none"
          data-testid="design-font-list"
        >
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              rest(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                step(e.key === 'ArrowDown' ? 1 : -1);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const one = at ?? (shown.length === 1 ? shown[0]!.name : null);
                if (one) pick(one);
              }
            }}
            placeholder={P.fontFind}
            aria-label={P.fontFind}
            className="mb-1 h-8 w-full rounded-control border border-border-strong bg-card px-2 text-[13px] text-text placeholder:text-placeholder focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-ring"
            data-testid="design-font-find"
          />
          <ul
            ref={list}
            role="listbox"
            aria-label={P.font}
            className="max-h-[min(340px,50vh)] overflow-y-auto"
            onMouseLeave={() => rest(null)}
          >
            {shown.map((f) => (
              <li
                key={f.name}
                role="option"
                aria-selected={f.name === value}
                data-font={f.name}
                data-resting={f.name === at || undefined}
                className={cn(
                  'flex h-9 cursor-pointer select-none items-center gap-2 rounded-[6px] px-2 text-[15px] text-text',
                  f.name === at && 'bg-card-2',
                )}
                onMouseEnter={() => rest(f.name)}
                onClick={() => pick(f.name)}
                data-testid="design-font-option"
              >
                <span className="min-w-0 flex-1 truncate" style={faceOf(f.name)}>
                  {f.name}
                </span>
                {f.tag ? (
                  <span className="flex-none text-[11.5px] text-text-3">{f.tag}</span>
                ) : null}
                {f.name === value ? (
                  <Check className="h-3.5 w-3.5 flex-none text-accent" aria-hidden />
                ) : null}
              </li>
            ))}
            {shown.length ? null : (
              <li className="px-2 py-2 text-[12.5px] leading-snug text-text-3">
                {P.fontNone(q.trim())}
              </li>
            )}
          </ul>
          <p className="mt-1 border-t border-border px-2 pt-1.5 text-[12px] leading-snug text-text-3">
            {P.fontTry}
          </p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
