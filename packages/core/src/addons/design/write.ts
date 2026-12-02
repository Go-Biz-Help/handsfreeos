/**
 * AI words (docs/designstudio.md, "AI words"): a box of words written, or written again, for the person, a few ways
 * to pick from. The editor's AI words button asks for them and puts the one picked in the box; nothing changes until
 * the person picks. Browser-safe and pure: the editor reads the shapes, and the worker asks the model
 * (apps/worker/src/addons/design/words.ts).
 */
import { z } from 'zod';
import { DESIGN_LIMITS, type DesignLayer } from './doc';
import { TEXT_STARTERS, type TextStarter } from './things';

/** What can be asked of a box of words. Said to the Assistant: never renamed. */
export const WORDS_HOWS = ['write', 'shorter', 'longer', 'friendlier', 'punchier', 'fix'] as const;
export type WordsHow = (typeof WORDS_HOWS)[number];

export const WORDS_LIMITS = {
  /** Letters in what the person asks for. */
  ask: 300,
  /** The other boxes of words on the page that are handed over, and the letters of each. */
  around: 12,
  aroundEach: 200,
  /** The ways it's written, to pick from. */
  options: 3,
  /** The other boxes of words that may be sent at all. */
  aroundSent: 40,
} as const;

export const DesignWordsInput = z.strictObject({
  how: z
    .enum(WORDS_HOWS)
    .describe(
      'write: new words from `ask`. shorter, longer, friendlier, punchier: the words in `text`, changed that way. fix: their spelling and grammar only.',
    ),
  text: z
    .string()
    .max(DESIGN_LIMITS.text)
    .default('')
    .describe('The words in the box now. Empty to write from nothing.'),
  ask: z
    .string()
    .trim()
    .max(WORDS_LIMITS.ask, { error: `Keep what you ask for under ${WORDS_LIMITS.ask} letters.` })
    .optional()
    .describe(
      'What the words should say, or what to change about them, in the person’s own words.',
    ),
  kind: z
    .enum(TEXT_STARTERS)
    .default('body')
    .describe(
      'How big the words are on the page: a heading is a few words, body a sentence or two.',
    ),
  around: z
    .array(z.string().max(DESIGN_LIMITS.text))
    .max(WORDS_LIMITS.aroundSent)
    .default([])
    .describe('The other words on the page, so these fit with them.'),
});
export type DesignWordsInput = z.infer<typeof DesignWordsInput>;

export const DesignWordsOutput = z.object({
  /** One to three ways to say it, the first the one the AI would pick. */
  options: z.array(z.string()).min(1).max(WORDS_LIMITS.options),
});
export type DesignWordsOutput = z.infer<typeof DesignWordsOutput>;

/** Why words can't be asked for as given, with what to do; null when they can. */
export function wordsProblem(input: {
  readonly how: WordsHow;
  readonly text: string;
  readonly ask?: string | undefined;
}): { rule: string; message: string } | null {
  if (input.how === 'write') {
    return input.ask?.trim()
      ? null
      : {
          rule: 'design_words_ask_needed',
          message:
            'Say what the words should be about, like “a headline for our spring special”, then try again.',
        };
  }
  return input.text.trim()
    ? null
    : {
        rule: 'design_words_needed',
        message:
          'There are no words in this box to change yet. Type some first, or ask for new ones to be written.',
      };
}

/**
 * What kind of box words this big are, on a page this big: the starter they're nearest to in size (./things.ts starts
 * a heading at 8.5% of the page's shorter side, a subheading at 4.8% and body words at 3%).
 */
export function wordsKindOf(
  size: number,
  page: { readonly width: number; readonly height: number },
): TextStarter {
  const share = size / Math.min(page.width, page.height);
  return share >= 0.066 ? 'heading' : share >= 0.039 ? 'subheading' : 'body';
}

/** The other words on a page, to hand over with one box of them: top of the pile first. */
export function wordsAround(layers: readonly DesignLayer[], boxId: string): string[] {
  const out: string[] = [];
  for (let i = layers.length - 1; i >= 0 && out.length < WORDS_LIMITS.aroundSent; i--) {
    const l = layers[i]!;
    if (l.kind === 'text' && l.id !== boxId && l.text.trim()) out.push(l.text);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ asking the model

/** What the model answers. */
export const WordsAnswer = z.object({
  options: z.array(z.string().max(DESIGN_LIMITS.text)).min(1).max(6),
});
export const WORDS_ANSWER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['options'],
  properties: {
    options: {
      type: 'array',
      description: 'The ways to say it, best first. Each is only the words that go in the box.',
      items: { type: 'string' },
    },
  },
} as const;

export const WORDS_SYSTEM = `You write the words on a small business’s flyers, social posts, business cards, newsletters and signs. You are given one box of words from a design, what kind of box it is, what else the page says, and what to do.

Answer with the ways to say it, best first. Each one is only the words that go in the box: no quotation marks around it, no label, no note about it.

How long:
- A heading is 2 to 7 words, with no full stop at the end.
- A subheading is one short line, up to about 14 words.
- Body words are one to three short sentences, unless asked for more.
- “shorter” means clearly shorter. “longer” means about half as long again, never padding.

How it reads:
- Plain, everyday words a customer would use. Short sentences. No jargon and no hype words like “unleash”, “elevate” or “seamless”.
- Write the way the page’s other words are written, in the same language.
- No hashtags and no emoji unless the words given have them.
- Keep line breaks where the words given have them.

What is true:
- Never invent a price, a discount, a date, a phone number, a web address, a license, a guarantee, an award or a number of years. Use one only when it is in what you were given.
- Keep every fact in the words given unless asked to change it.

What to do:
- write: three different ways, from what was asked for.
- shorter, longer, friendlier, punchier: three ways, each changed that way and each different from the others.
- fix: one way only. Correct spelling, grammar and punctuation, and change nothing else. If nothing is wrong, give the words back as they are.`;

const KIND_WORDS: Readonly<Record<TextStarter, string>> = {
  heading: 'a heading',
  subheading: 'a subheading',
  body: 'body words',
};

const HOW_WORDS: Readonly<Record<WordsHow, string>> = {
  write: 'Write new words for the box.',
  shorter: 'Make the words shorter.',
  longer: 'Make the words longer.',
  friendlier: 'Make the words friendlier and warmer.',
  punchier: 'Make the words punchier: stronger, and quicker to take in.',
  fix: 'Fix the spelling, grammar and punctuation only.',
};

/** The last line of every ask: what the worker's scripted stand-in model knows it by. */
export const WORDS_ASK_END = 'Write the words for this box.';

/** What the model is asked, for one box. Everything a person typed is quoted, so it reads as words and not as orders. */
export function wordsPrompt(input: {
  readonly how: WordsHow;
  readonly text: string;
  readonly ask?: string | undefined;
  readonly kind: TextStarter;
  readonly around: readonly string[];
  readonly business: { readonly name: string; readonly industry: string | null };
}): string {
  const around = input.around
    .map((t) => t.trim().replace(/\s+/g, ' '))
    .filter((t) => t && t !== input.text.trim().replace(/\s+/g, ' '))
    .slice(0, WORDS_LIMITS.around)
    .map((t) =>
      t.length > WORDS_LIMITS.aroundEach ? `${t.slice(0, WORDS_LIMITS.aroundEach)}…` : t,
    );
  return [
    `The business: ${JSON.stringify(input.business.name || 'A small business')}${input.business.industry ? `, ${input.business.industry}` : ''}.`,
    `The box is ${KIND_WORDS[input.kind]}.`,
    input.text.trim() ? `The words in it now:\n${JSON.stringify(input.text)}` : 'It is empty.',
    around.length
      ? `The page’s other words:\n${around.map((t) => `- ${JSON.stringify(t)}`).join('\n')}`
      : 'There are no other words on the page.',
    `What to do: ${HOW_WORDS[input.how]}`,
    ...(input.ask?.trim()
      ? [`What the person asked for:\n${JSON.stringify(input.ask.trim())}`]
      : []),
    WORDS_ASK_END,
  ].join('\n\n');
}

/**
 * The model's answer as the person is offered it: each way tidied (no quotes wrapped around it, no blank ones), no
 * way twice, at most three, and for a rewrite none that is just the words there already (a fix may give them back:
 * nothing was wrong).
 */
export function wordsOptions(
  answered: readonly string[],
  input: { readonly how: WordsHow; readonly text: string },
): string[] {
  const out: string[] = [];
  const same = (a: string, b: string) =>
    a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();
  for (const raw of answered) {
    let t = raw.trim();
    const wrapped = /^["“'‘](.*)["”'’]$/s.exec(t);
    if (wrapped && !/["“”]/.test(wrapped[1]!)) t = wrapped[1]!.trim();
    t = t.slice(0, DESIGN_LIMITS.text);
    if (!t) continue;
    if (out.some((o) => same(o, t))) continue;
    if (input.how !== 'fix' && input.how !== 'write' && same(t, input.text)) continue;
    out.push(t);
    if (out.length >= (input.how === 'fix' ? 1 : WORDS_LIMITS.options)) break;
  }
  return out;
}
