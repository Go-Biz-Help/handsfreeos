/**
 * AI words in the worker (docs/designstudio.md, "AI words"): the editor's AI words button, and the Assistant's
 * `design_write_words`. One ask of the model inside the business's daily AI limit, answered as up to three ways to
 * say it. Nothing is saved here: the editor puts the one the person picks in the box, as their own change.
 *
 * Refusals a person reads: 400 `design_words_ask_needed` or `design_words_needed`; 429 `budget_reached`; 402
 * `wallet_empty`; 503 `ai_not_configured` or `ai_busy`; 502 `ai_failed`.
 */
import { readKit } from '@hfos/core/addons/design/ops/common';
import {
  DesignWordsInput,
  WORDS_ANSWER_SCHEMA,
  WORDS_SYSTEM,
  WordsAnswer,
  wordsOptions,
  wordsProblem,
  wordsPrompt,
} from '@hfos/core/addons/design/write';
import { industryLabel } from '@hfos/core';
import { HfosError } from '@hfos/core/server';
import { asWorker } from '@hfos/db/client';
import type { z } from 'zod';
import {
  AI_BUDGET_MESSAGE,
  AI_BUSY_MESSAGE,
  AI_UNAVAILABLE_MESSAGE,
  AiAskError,
  askStructured,
} from '../../ai/ask';
import type { AddonWorkerAction } from '../types';

export const WORDS_ACTION = 'design.words.write';

const FAILED = 'The AI couldn’t write that just now. Try again in a minute.';

/** Why the model couldn't be asked, in words for the person. */
function aiRefusal(e: AiAskError): HfosError {
  switch (e.code) {
    case 'ai_unavailable':
      return HfosError.rule('ai_not_configured', 503, AI_UNAVAILABLE_MESSAGE);
    case 'budget_reached':
      return HfosError.rule('budget_reached', 429, e.message || AI_BUDGET_MESSAGE);
    case 'wallet_empty':
      return HfosError.rule('wallet_empty', 402, e.message);
    default:
      return e.retryable
        ? HfosError.rule('ai_busy', 503, AI_BUSY_MESSAGE)
        : HfosError.rule('ai_failed', 502, FAILED);
  }
}

export const writeWordsNow: AddonWorkerAction<z.output<typeof DesignWordsInput>> = {
  permission: 'design.use',
  ai: {
    tool: 'design_write_words',
    description:
      'Get up to three ways to say the words for one box on a design, written by Design Studio’s own writer in the business’s voice: how write (new words from ask), shorter, longer, friendlier, punchier, or fix (spelling and grammar only), with the words there now as text, the kind of box (heading, subheading or body) and the page’s other words as around. It changes nothing: put the one the person picks on the design with design_change_design.',
    autonomy: 'auto',
    keywords: ['headline', 'rewrite the words', 'shorter', 'punchier', 'fix spelling', 'tagline'],
  },
  input: DesignWordsInput,
  async run(ctx, input) {
    const problem = wordsProblem(input);
    if (problem) throw HfosError.rule(problem.rule, 400, problem.message);
    const kit = await asWorker(ctx.db, ctx.scope, (tx) => readKit(tx, ctx.scope.workspaceId));
    let answered: string[];
    try {
      const { value } = await askStructured(ctx, ctx.scope, {
        system: WORDS_SYSTEM,
        messages: [
          {
            role: 'user',
            content: wordsPrompt({
              ...input,
              business: {
                name: kit.business.name,
                industry: kit.industry ? industryLabel(kit.industry) : null,
              },
            }),
          },
        ],
        schema: WORDS_ANSWER_SCHEMA,
        zod: WordsAnswer,
        maxTokens: 1200,
        usage: { source: 'addon', addonId: ctx.manifest.id },
      });
      answered = value.options;
    } catch (e) {
      throw e instanceof AiAskError ? aiRefusal(e) : e;
    }
    const options = wordsOptions(answered, input);
    if (!options.length) throw HfosError.rule('ai_failed', 502, FAILED);
    return { options };
  },
};
