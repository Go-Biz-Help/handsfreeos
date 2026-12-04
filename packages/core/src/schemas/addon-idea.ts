/**
 * Add-on ideas (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 2): what an add-on's AI keeps, what a person
 * sees on Home and in the add-on's Ideas list, and their two answers. See packages/core/src/addons/ideas.ts.
 */
import { z } from 'zod';
import { ADDON_IDEA_STATES, MAX_AI_IDEAS_DAILY_CAP_CENTS } from '../addons/ideas';
import { addonId } from './addon';
import { isoDateTime, uuid } from './common';

const line = (max: number) => z.string().trim().min(1).max(max);
const ids = z.array(uuid).max(50);

/** What Yes runs as the person who presses it: one command, its input, and the button's words. */
export const AddonIdeaAction = z.object({
  /** A command of the add-on's own, or one another add-on takes asks for (its `takesAsks`). */
  name: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/, 'Not a command.'),
  /** Its input, without the business: that's put on when it runs. */
  input: z.record(z.string(), z.unknown()),
  /** What pressing Yes does, in a few words ("Make the Just Listed post"). */
  what: line(200),
});

/** One step of how an idea came about, once AIs hand work to each other (round 4). */
export const AddonIdeaStep = z.object({
  addonId,
  /** What that AI did, in plain words. */
  did: line(300),
});

/** What the worker keeps, as the system acting for the add-on whose idea it is. */
export const AddonIdeaKeepInput = z.object({
  workspaceId: uuid,
  title: line(200),
  words: line(1000),
  /** Everything it was made from: a person sees it only if they see all of these. */
  sources: z
    .object({
      records: ids.default([]),
      people: ids.default([]),
      conversations: ids.default([]),
    })
    .default({ records: [], people: [], conversations: [] }),
  steps: z.array(AddonIdeaStep).max(10).default([]),
  action: AddonIdeaAction.nullable().default(null),
  urgent: z.boolean().default(false),
  /** The AI's own name for what it's about: one like it answered in the last month isn't kept again. */
  likeKey: line(200).nullable().default(null),
  /** What making it cost, in cents (fractions kept). */
  costCents: z.number().min(0).max(100_000).default(0),
});
export const AddonIdeaKeepOutput = z.object({
  /** The idea kept, or null when it wasn't (`why`). */
  ideaId: uuid.nullable(),
  why: z.enum(['kept', 'repeat']),
});

/** One idea, as Home and the add-on's Ideas list show it. */
export const AddonIdeaRow = z.object({
  id: uuid,
  addonId,
  /** The add-on's name, as the catalogue has it. */
  addonName: z.string(),
  title: z.string(),
  words: z.string(),
  urgent: z.boolean(),
  state: z.enum(ADDON_IDEA_STATES),
  /** What Yes does, or null: the idea is only something to know, answered with Got it. */
  yesWhat: z.string().nullable(),
  steps: z.array(AddonIdeaStep),
  createdAt: isoDateTime,
  answeredAt: isoDateTime.nullable(),
  /** Who answered, by name. */
  answeredBy: z.string().nullable(),
  outcome: z.string().nullable(),
});
export type AddonIdeaRow = z.output<typeof AddonIdeaRow>;

export const AddonIdeaListInput = z.object({
  workspaceId: uuid,
  /** One add-on's ideas (its Ideas list), or every add-on's (Home). */
  addonId: addonId.optional(),
  /** New ones only (Home), or new then the last 30 days answered (the Ideas list). */
  only: z.enum(['new', 'all']).default('all'),
  limit: z.number().int().min(1).max(100).default(50),
});
export const AddonIdeaListOutput = z.object({
  ideas: z.array(AddonIdeaRow),
  /** Today's ideas money, and whether it's used up (ideas pause until midnight). */
  capCents: z.number().int(),
  spentTodayCents: z.number().int(),
  paused: z.boolean(),
  /** For one add-on: whether its ideas are switched on here. */
  on: z.boolean().nullable(),
});
export type AddonIdeaList = z.output<typeof AddonIdeaListOutput>;

export const AddonIdeaAnswerInput = z.object({ workspaceId: uuid, ideaId: uuid });
export const AddonIdeaAnswerOutput = z.object({
  ideaId: uuid,
  state: z.enum(ADDON_IDEA_STATES),
  /** What happened, in plain words, when Yes ran something. */
  outcome: z.string().nullable(),
});

/** Each add-on's ideas switch, in its settings. */
export const AddonSetIdeasInput = z.object({ workspaceId: uuid, addonId, on: z.boolean() });
export const AddonSetIdeasOutput = z.object({ addonId, on: z.boolean() });

/** What the add-ons' AIs may spend on ideas in a day, inside the daily AI limit. Zero pauses them. */
export const WalletAiIdeasCapInput = z.strictObject({
  workspaceId: uuid,
  aiIdeasDailyCapCents: z.int().min(0).max(MAX_AI_IDEAS_DAILY_CAP_CENTS),
});
export const WalletAiIdeasCapOutput = z.strictObject({
  workspaceId: uuid,
  aiIdeasDailyCapCents: z.int(),
});
