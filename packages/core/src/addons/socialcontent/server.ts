/**
 * AI Social Media Content Creator, server side: its commands and queries (docs/socialcontent.md,
 * docs/addon-architecture.md). Each is an ordinary kernel operation stamped with the add-on, so it's refused, for
 * every kind of actor, while the add-on is off, and everything it does is its own in history. The business logic
 * lives here and in ./standouts.ts: never in its screens, never in a prompt.
 */
import type { AddonServerModule } from '../server';
import { SOCIALCONTENT_LOOK_ALIKES, SOCIALCONTENT_PLACES } from './ai-places';
import { socialcontentAddon } from './manifest';
import { briefQueries } from './ops/brief';
import { contentCommands, contentQueries } from './ops/content';
import { linkCommands } from './ops/links';
import { notesCommands, notesQueries } from './ops/notes';
import { OWN_EXTENSION, ownCommands } from './ops/own';
import { LOOK_EXTENSION, pickedCommands, pickedQueries } from './ops/picked';
import { POSTING_EXTENSION, postingCommands } from './ops/posting';
import { EXTENSION, readingCommands } from './ops/reading';
import { researchCommands, researchQueries } from './ops/research';
import { reviewCommands, reviewQueries } from './ops/reviews';
import { scheduleCommands, scheduleQueries } from './ops/schedule';
import { setupCommands } from './ops/setup';
import { workerCommands } from './ops/worker';

export const socialcontentAddonServer: AddonServerModule = {
  manifest: socialcontentAddon,
  ai: { places: SOCIALCONTENT_PLACES, lookAlikes: SOCIALCONTENT_LOOK_ALIKES },
  commands: [
    ...researchCommands,
    ...notesCommands,
    ...linkCommands,
    ...contentCommands,
    ...postingCommands,
    ...pickedCommands,
    ...ownCommands,
    ...readingCommands,
    ...workerCommands,
    ...scheduleCommands,
    ...setupCommands,
    ...reviewCommands,
  ],
  queries: [
    ...researchQueries,
    ...notesQueries,
    ...contentQueries,
    ...pickedQueries,
    ...scheduleQueries,
    ...briefQueries,
    ...reviewQueries,
  ],
  notForTheAssistant: {
    'socialcontent.work.next': EXTENSION,
    'socialcontent.work.finish': EXTENSION,
    'socialcontent.work.progress': EXTENSION,
    'socialcontent.creators.found': EXTENSION,
    'socialcontent.creator.read': EXTENSION,
    'socialcontent.posts.save': EXTENSION,
    'socialcontent.post.next': POSTING_EXTENSION,
    'socialcontent.post.went': POSTING_EXTENSION,
    'socialcontent.post.look_next': LOOK_EXTENSION,
    'socialcontent.post.looked': LOOK_EXTENSION,
    'socialcontent.own.next': OWN_EXTENSION,
    'socialcontent.own.read': OWN_EXTENSION,
  },
};
