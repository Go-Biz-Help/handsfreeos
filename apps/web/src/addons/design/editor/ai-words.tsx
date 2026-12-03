'use client';
/**
 * AI words (docs/designstudio.md, "AI words"): at the top of the panel for a box of words. Ask for new words, or for
 * the ones there shorter, longer, friendlier, punchier or with their spelling fixed. Up to three ways come back, and
 * pressing one puts it in the box as one change, so Undo brings the old words back. Nothing changes until one is
 * pressed. The worker asks the model (`design.words.write`), inside the business's daily AI limit.
 */
import type { TextStarter } from '@hfos/core/addons/design/things';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import {
  WORDS_HOWS,
  WORDS_LIMITS,
  wordsProblem,
  type WordsHow,
} from '@hfos/core/addons/design/write';
import { Check, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ApiError, errorMessage } from '@/lib/api/client';
import { workerPost } from '@/lib/api/worker';
import { cn } from '@/lib/utils';

const A = DESIGN_WORDS.editor.aiWords;

type Rewrite = Exclude<WordsHow, 'write'>;
const REWRITES = WORDS_HOWS.filter((h): h is Rewrite => h !== 'write');

const same = (a: string, b: string) =>
  a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();

/** What goes with the box's own words: whose business, what kind of box, and what else the page says. */
export interface AiWordsFor {
  readonly workspaceId: string;
  readonly kind: TextStarter;
  readonly around: readonly string[];
}

export function AiWords({
  text,
  from,
  onUse,
}: {
  /** The words in the box now. */
  text: string;
  from: AiWordsFor;
  onUse: (text: string) => void;
}) {
  const [ask, setAsk] = useState('');
  const [going, setGoing] = useState<WordsHow | null>(null);
  const [found, setFound] = useState<readonly string[] | null>(null);
  const [used, setUsed] = useState<number | null>(null);
  const [said, setSaid] = useState<{ wrong: boolean; text: string } | null>(null);
  /** Which ask is the newest: an answer to an older one, or to a box no longer picked, is dropped. */
  const asked = useRef(0);
  const box = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      asked.current = -1;
    },
    [],
  );

  async function go(how: WordsHow) {
    const problem = wordsProblem({ how, text, ask });
    if (problem) {
      setSaid({ wrong: true, text: problem.message });
      if (how === 'write') box.current?.focus();
      return;
    }
    const mine = ++asked.current;
    setGoing(how);
    setSaid(null);
    setFound(null);
    setUsed(null);
    try {
      const out = await workerPost<{ options: string[] }>(
        '/v1/addons/design/actions/design.words.write',
        {
          workspaceId: from.workspaceId,
          input: {
            how,
            text,
            kind: from.kind,
            around: from.around,
            ...(how === 'write' ? { ask: ask.trim() } : {}),
          },
        },
      );
      if (asked.current !== mine) return;
      if (how === 'fix' && same(out.options[0] ?? '', text))
        setSaid({ wrong: false, text: A.nothingToFix });
      else setFound(out.options);
    } catch (e) {
      if (asked.current !== mine) return;
      // The refusal says what to do: today's AI limit, the AI not set up, or to try again.
      setSaid({
        wrong: true,
        text: e instanceof ApiError && e.status !== 0 ? errorMessage(e) : A.failed,
      });
    } finally {
      if (asked.current === mine) setGoing(null);
    }
  }

  return (
    <section
      className="flex flex-col gap-2.5 rounded-menu border border-border bg-card-2 p-3"
      aria-label={A.title}
      data-testid="design-ai-words"
    >
      <h3 className="flex items-center gap-1.5 text-[12.5px] font-medium text-text">
        <Sparkles className="h-3.5 w-3.5 text-accent-text" strokeWidth={1.75} aria-hidden />
        {A.title}
      </h3>
      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!going) void go('write');
        }}
      >
        <input
          ref={box}
          aria-label={A.ask}
          placeholder={A.ask}
          title={A.askHint}
          value={ask}
          maxLength={WORDS_LIMITS.ask}
          onChange={(e) => setAsk(e.target.value)}
          className="h-8 min-w-0 flex-1 rounded-control border border-border-strong bg-card px-2 text-[13px] text-text placeholder:text-text-3 focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-ring"
          data-testid="design-ai-ask"
        />
        <Button
          type="submit"
          size="sm"
          loading={going === 'write'}
          disabled={!!going}
          data-testid="design-ai-write"
        >
          {A.write}
        </Button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        {REWRITES.map((how) => (
          <button
            key={how}
            type="button"
            disabled={!!going || !text.trim()}
            onClick={() => void go(how)}
            className="h-7 rounded-full border border-border-strong bg-card px-2.5 text-[12.5px] font-medium text-text-2 hover:bg-card hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            data-testid={`design-ai-${how}`}
          >
            {A.hows[how]}
          </button>
        ))}
      </div>
      {going ? (
        <p className="text-[12.5px] text-text-2" role="status" data-testid="design-ai-going">
          {A.going}
        </p>
      ) : said ? (
        <p
          className={cn(
            'text-[12.5px] leading-snug',
            said.wrong ? 'text-danger-text' : 'text-text-2',
          )}
          role={said.wrong ? 'alert' : 'status'}
          data-testid="design-ai-said"
        >
          {said.text}
        </p>
      ) : null}
      {found ? (
        <div className="flex flex-col gap-1.5" data-testid="design-ai-options">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[12px] leading-snug text-text-3" role="status">
              {used === null ? A.pick : A.used}
            </p>
            <button
              type="button"
              title={A.close}
              aria-label={A.close}
              onClick={() => {
                setFound(null);
                setUsed(null);
              }}
              className="-mr-1 -mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-control text-text-3 hover:bg-card hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              data-testid="design-ai-close"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
          {found.map((option, i) => (
            <button
              key={`${i}:${option}`}
              type="button"
              aria-label={`${A.option(i + 1, found.length)}: ${option}`}
              aria-pressed={used === i}
              onClick={() => {
                onUse(option);
                setUsed(i);
              }}
              className={cn(
                'flex items-start gap-1.5 whitespace-pre-wrap break-words rounded-control border px-2.5 py-2 text-left text-[12.5px] leading-snug focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                used === i
                  ? 'border-accent-soft bg-accent-soft text-accent-text'
                  : 'border-border-strong bg-card text-text hover:border-accent',
              )}
              data-testid={`design-ai-option-${i}`}
            >
              <span className="min-w-0 flex-1">{option}</span>
              {used === i ? <Check className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
