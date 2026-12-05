/**
 * AI Sales Coach, server side: its commands and queries (docs/salescoach.md, docs/addon-architecture.md). Each is an
 * ordinary kernel operation stamped with the add-on, so it's refused, for every kind of actor, while the add-on is
 * off, and everything it does is its own in history. The business logic lives here and in ./coach.ts: never in its
 * screens, never in a prompt.
 */
import type { AddonServerModule } from '../server';
import { SALESCOACH_LOOK_ALIKES, SALESCOACH_PLACES } from './ai-places';
import { salescoachAddon } from './manifest';
import { briefQueries } from './ops/brief';
import { callCommands, callQueries } from './ops/calls';
import { learningCommands, learningQueries } from './ops/learning';
import { playbookCommands, playbookQueries } from './ops/playbooks';
import { suggestionCommands, suggestionQueries } from './ops/suggestions';
import { trendQueries } from './ops/trends';

export const salescoachAddonServer: AddonServerModule = {
  manifest: salescoachAddon,
  ai: { places: SALESCOACH_PLACES, lookAlikes: SALESCOACH_LOOK_ALIKES },
  commands: [...playbookCommands, ...callCommands, ...suggestionCommands, ...learningCommands],
  queries: [
    ...playbookQueries,
    ...callQueries,
    ...suggestionQueries,
    ...learningQueries,
    ...trendQueries,
    ...briefQueries,
  ],
  notForTheAssistant: {
    'salescoach.call.delete': 'Deleting a coached call is for good, and risk 4 (2026-10-16).',
  },
};
