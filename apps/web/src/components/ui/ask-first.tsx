'use client';
import { ASK_FIRST_WORDS, askFirstOf } from '@hfos/core';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from './button';
import { Dialog, DialogContent } from './dialog';

/**
 * The app's own "are you sure?" box, in place of the browser's plain grey one (1 Dec 2026). Any code can ask:
 *
 *   if (!(await askFirst({ title: 'Delete the task “Call Sam”?', yes: 'Delete', danger: true }))) return;
 *
 * It answers true for the yes button (or Enter), false for Cancel, Esc or a click outside. One box at a time: a second
 * question waits for the first. `<AskFirstHost />` draws it, once, from the root layout's signed-in extras, which load
 * just after the page: a question asked before then waits for it. On a page without it (a customer's page) the
 * browser's own box stands in after two seconds, so a question is never skipped.
 */

export interface AskFirst {
  readonly title: string;
  readonly body?: ReactNode;
  /** The yes button's words: "Delete", "Remove", "Leave". */
  readonly yes?: string;
  readonly no?: string;
  /** A red yes button, for something hard to take back. */
  readonly danger?: boolean;
}

interface Asked extends AskFirst {
  readonly answer: (yes: boolean) => void;
}

let show: ((q: Asked) => void) | null = null;
const waiting: Asked[] = [];
/** Who asked before the box had loaded (it loads just after the page): they hear once it has. */
const early = new Set<() => void>();

/** The box, once it's on the page; null if it isn't within two seconds. */
function theBox(): Promise<((q: Asked) => void) | null> {
  if (show) return Promise.resolve(show);
  return new Promise((resolve) => {
    const ready = () => {
      clearTimeout(timer);
      early.delete(ready);
      resolve(show);
    };
    const timer = setTimeout(() => {
      early.delete(ready);
      resolve(null);
    }, 2000);
    early.add(ready);
  });
}

/** Above 0 while the demo player presses something for the presenter (components/demo): every question says yes. */
let yesToAll = 0;

/**
 * Runs `press` with every question it asks answered yes at once: the demo player's step, which the presenter already
 * chose, and a box would stop the scene halfway. Only what's asked during the press itself (before its first wait).
 */
export function sayingYes(press: () => void): void {
  yesToAll += 1;
  try {
    press();
  } finally {
    yesToAll -= 1;
  }
}

export async function askFirst(q: AskFirst): Promise<boolean> {
  if (yesToAll > 0) return true;
  const open = await theBox();
  if (!open) {
    const words = typeof q.body === 'string' ? `${q.title}\n\n${q.body}` : q.title;
    return window.confirm(words);
  }
  return new Promise((resolve) => open({ ...q, answer: resolve }));
}

/** The same, for a question written as one string: its title, the rest and the yes button come from the words. */
export const askFirstText = (text: string): Promise<boolean> => askFirst(askFirstOf(text));

export function AskFirstHost() {
  const [asked, setAsked] = useState<Asked | null>(null);

  useEffect(() => {
    show = (q) => {
      setAsked((now) => {
        if (now) {
          waiting.push(q);
          return now;
        }
        return q;
      });
    };
    early.forEach((ready) => ready());
    return () => {
      show = null;
    };
  }, []);

  function answer(yes: boolean) {
    asked?.answer(yes);
    setAsked(waiting.shift() ?? null);
  }

  return (
    <Dialog open={!!asked} onOpenChange={(open) => !open && answer(false)}>
      {asked ? (
        <DialogContent
          title={asked.title}
          description={asked.body}
          onOpenAutoFocus={(e) => {
            // The yes button takes Enter, as the browser's box did.
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)
              ?.querySelector<HTMLButtonElement>('[data-testid="ask-first-yes"]')
              ?.focus();
          }}
        >
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => answer(false)} data-testid="ask-first-no">
              {asked.no ?? ASK_FIRST_WORDS.no}
            </Button>
            <Button
              variant={asked.danger ? 'danger' : 'primary'}
              onClick={() => answer(true)}
              data-testid="ask-first-yes"
            >
              {asked.yes ?? ASK_FIRST_WORDS.yes}
            </Button>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
