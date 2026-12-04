/**
 * What HandsFreeOS can do here, for the Assistant (docs/addon-readiness-audit.md §8). The answer is worked out in
 * code from what the business has on and what the person may use (packages/core/src/addons/ai.ts), never from the
 * prompt: what they can do now, what an owner or admin can give them or turn back on, and — only for people who can
 * add add-ons, only when nothing here does what they asked — an add-on that would. Planned add-ons are never offered as
 * something to add. The add-ons' own tools aren't listed here: the Assistant derives them from their operations.
 *
 * `ask_addon_ai` (the add-on teamwork plan, round 5): people chat only here, and the Assistant asks an add-on's own AI
 * for them. That AI answers from its brief and its reads, run as the person asking, and never changes anything: what
 * should change comes as the Assistant's own cards. Offered only while some add-on AI may be asked
 * (`askableAddonAis`), which the per-business part lists.
 */
import { z } from 'zod';
import { define } from './tool-kit';

export const addonTools = [
  define({
    name: 'find_capabilities',
    description:
      'What HandsFreeOS can do for this person here, worked out from the features and add-ons this business has on: what they can do now (best matches for their need first), what is here but not theirs (an owner or admin can give them access), and what is installed but turned off (an owner or admin can turn it back on). For someone who can add add-ons it may also name up to two add-ons that would do what they asked, when nothing here does. Call it when they ask what HandsFreeOS can do or whether it can do something, and before saying you can’t do something they asked for, with their need in their words.',
    input: z.object({
      need: z
        .string()
        .trim()
        .max(500)
        .optional()
        .describe('What they want to do, in their own words'),
      includePlanned: z
        .boolean()
        .default(false)
        .describe(
          'Also list what is planned and not available yet: only when they ask what is coming',
        ),
    }),
    autonomy: 'auto',
    permission: 'assistant.use',
  }),
  define({
    name: 'ask_addon_ai',
    description:
      'Ask one add-on’s own AI (one listed under Add-on AIs you can ask) a question about its part of the business, for this person: what to post this week, which deals need a push, how a job is going. It reads its add-on’s brief and look-ups as this person, with only what they may see, and answers in a few lines. It never changes anything: when its answer says something should change, do that with your own tools and cards. Ask when the question is about that add-on’s work and its judgment helps; for a plain fact, its own look-ups are quicker. Two questions to two add-ons can go at once.',
    input: z.object({
      addon: z
        .string()
        .trim()
        .min(2)
        .max(16)
        .describe('The add-on’s id, as Add-on AIs you can ask shows it'),
      question: z
        .string()
        .trim()
        .min(1)
        .max(1000)
        .describe(
          'What to ask, in plain words, with the names, dates and ids it needs: it can’t see this chat',
        ),
    }),
    autonomy: 'auto',
    permission: 'assistant.use',
  }),
] as const;
