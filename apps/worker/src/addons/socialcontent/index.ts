/**
 * AI Social Media Content Creator in the worker (docs/socialcontent.md): the AI's niches and the words to search for
 * them (./niches.ts), the weekly and monthly reading it queues for the business's reading computer (decision 11), and
 * the AI's notes on the standouts, the Playbook, the ideas and watching videos (./notes.ts), and the business's own
 * posts, their calendar and their pictures (./content.ts), and setting itself up with no press: niches, the best
 * creators, then writing (./setup.ts).
 * The reading itself is the HandsFreeOS Social extension's, on that computer. The worker hands it work only while
 * it's on, and everything it does through the kernel (with `ctx.actor`) is refused the moment it's turned off.
 */
import { workQueue } from '@hfos/core/addons/socialcontent/ops/worker';
import { catalogAddon, executeCommand } from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import { scheduleAddonJob } from '../queue';
import type {
  AddonJobHandler,
  AddonScopeContext,
  AddonSubscriber,
  AddonWorkerModule,
} from '../types';
import {
  CALENDAR_JOB,
  FILL_ACTION,
  fillCalendarNow,
  FROM_PICTURES_ACTION,
  fromPicturesNow,
  makePictureNow,
  OWN_PHOTO_ACTION,
  ownPhotoWordsNow,
  PICTURE_ACTION,
  REDRAW_ACTION,
  redrawPicturesNow,
  PICTURES_JOB,
  queueFill,
  queueTimes,
  REWRITE_ACTION,
  REWRITE_JOB,
  REWRITE_MANY_ACTION,
  rewriteManyNow,
  rewritePostNow,
  runCalendar,
  runPictures,
  runRewrite,
  runTimes,
  remakeLeft,
  TIMES_JOB,
  WRITE_ACTION,
  writePostNow,
} from './content';
import { READ_LOOK_ACTION, readLook } from './helper';
import { RESEARCH_JOB, runResearch } from './research';
import { REVIEW_JOB, reviewAsked, reviewPostsJob } from './reviews';
import { onNicheAdded, suggestNichesNow } from './niches';
import {
  onSetupMayGoOn,
  onWorkFinished,
  queueSetup,
  runSetup,
  SETUP_JOB,
  swapQuiet,
} from './setup';
import {
  NOTES_JOB,
  onOwnDoneWell,
  onPostsSaved,
  runNotes,
  suggestIdeasNow,
  WATCH_ACTION,
  watchPost,
  writePlaybookNow,
} from './notes';

const WEEKLY_JOB = 'socialcontent.weekly';
const MONTHLY_JOB = 'socialcontent.monthly';
const WEEK_MS = 7 * 86_400_000;
const MONTH_MS = 30 * 86_400_000;
/** Learning the hours waits this long after new posts, so a read's many saves make one run. */
const TIMES_LATER_MS = 10 * 60_000;

/**
 * Arms the weekly read, the monthly search and the weekly look for news (decision 38), from now: nothing that came due
 * while it was off runs late.
 */
async function armChecks(ctx: AddonScopeContext): Promise<void> {
  await asWorker(ctx.db, ctx.scope, async (tx) => {
    for (const [kind, every] of [
      [WEEKLY_JOB, WEEK_MS],
      [MONTHLY_JOB, MONTH_MS],
      [RESEARCH_JOB, WEEK_MS],
    ] as const)
      await scheduleAddonJob(
        tx,
        { id: ctx.manifest.id, generation: ctx.generation },
        {
          kind,
          dedupeKey: `${kind}:${ctx.scope.workspaceId}`,
          runAt: new Date(Date.now() + every),
          payload: {},
          workspaceId: ctx.scope.workspaceId,
          organizationId: ctx.scope.organizationId,
        },
      );
  });
}

/**
 * Turned on, or on again: the weekly reading and searching, setting up on its own (once a reading computer is picked,
 * decision 28), and the calendar's weekly top-up once it was ever filled and still fills on its own (turning it off
 * cancelled its queued work).
 */
async function onEnable(ctx: AddonScopeContext): Promise<void> {
  await armChecks(ctx);
  await queueSetup(ctx);
  // Pictures made before Instagram's shape, or before the check looked for a photo's mistakes, are made again (the
  // owner, 15 Nov).
  await remakeLeft(ctx);
  const [s] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ filled_at: Date | null; auto_fill: boolean }>(
      tx,
      sql`select filled_at, auto_fill from addon_socialcontent.settings where workspace_id = ${ctx.scope.workspaceId}`,
    ),
  );
  if (s?.filled_at && s.auto_fill) await queueFill(ctx, new Date(Date.now() + WEEK_MS), false);
}

/**
 * The main offer put live (or a new version of it): the calendar fills the open days now when it was filling before
 * and still fills on its own, since nothing is written while no offer is live (pick 7b). A first fill is setting
 * up's, once the lists for content are filled too (decision 32).
 */
const onOfferPublished: AddonSubscriber = async (ctx) => {
  await queueSetup(ctx);
  const [s] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ filled_at: Date | null; auto_fill: boolean }>(
      tx,
      sql`select filled_at, auto_fill from addon_socialcontent.settings where workspace_id = ${ctx.scope.workspaceId}`,
    ),
  );
  if (s?.filled_at && s.auto_fill) await queueFill(ctx, new Date(), true);
};

/**
 * Fill on its own turned back on (Settings → Posting, or the Calendar's switch): it fills the open days now. The plan
 * changed: AI picks' posts that haven't gone up move to its hours (decision 27).
 */
const onSettingsSaved: AddonSubscriber = async (ctx) => {
  const p = (ctx.event.payload ?? {}) as Record<string, unknown>;
  if (p['planChanged'] === true) await queueTimes(ctx, 0);
  if (p['fillTurnedOn'] === true) await queueFill(ctx, new Date(), true);
  // A reading computer picked, or picking or filling on its own turned on: setting up goes on (decision 28).
  if (p['readerPicked'] === true || p['pickTurnedOn'] === true || p['fillTurnedOn'] === true)
    await queueSetup(ctx);
};

/** A creator's posts saved: the notes; and AI picks learns the hours again, a little later (decision 25). */
const onCreatorPostsSaved: AddonSubscriber = async (ctx) => {
  await onPostsSaved(ctx);
  await queueTimes(ctx, TIMES_LATER_MS);
};

/** Its own post's numbers read: AI picks learns the hours again (decisions 25 and 27). */
const onOwnNumbersRead: AddonSubscriber = async (ctx) => {
  await queueTimes(ctx, TIMES_LATER_MS);
};

/**
 * Each studied creator's posts read again; then the next week's. Any pictures still not in Instagram's shape, or
 * made before the check looked for a photo's mistakes, are made again too (the owner, 15 Nov).
 */
const readWeekly: AddonJobHandler = async (ctx) => {
  await remakeLeft(ctx);
  await executeCommand(
    ctx.db,
    workQueue,
    { workspaceId: ctx.scope.workspaceId, kind: 'posts', askedFor: 'weekly' },
    ctx.actor,
    ctx.meta,
  );
  return { rescheduleAt: new Date(ctx.now + WEEK_MS) };
};

/**
 * Every ticked niche searched again for new creators; then the next month's. While it picks on its own, the creators it
 * picked that stopped posting or rarely stand out are swapped out first, and others picked once the searches end
 * (decision 31).
 */
const findMonthly: AddonJobHandler = async (ctx) => {
  const [s] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ auto_pick: boolean }>(
      tx,
      sql`select auto_pick from addon_socialcontent.settings where workspace_id = ${ctx.scope.workspaceId}`,
    ),
  );
  if (s?.auto_pick ?? true) await swapQuiet(ctx);
  await executeCommand(
    ctx.db,
    workQueue,
    { workspaceId: ctx.scope.workspaceId, kind: 'find', askedFor: 'monthly' },
    ctx.actor,
    ctx.meta,
  );
  return { rescheduleAt: new Date(ctx.now + MONTH_MS) };
};

export const socialcontentAddonWorker: AddonWorkerModule = {
  manifest: catalogAddon('socialcontent'),
  subscribers: {
    'socialcontent.settings.saved': onSettingsSaved,
    'socialcontent.niche.added': onNicheAdded,
    'socialcontent.posts.saved': onCreatorPostsSaved,
    'socialcontent.content.done_well': onOwnDoneWell,
    'socialcontent.content.read': onOwnNumbersRead,
    'socialcontent.work.finished': onWorkFinished,
    'socialcontent.playbook.written': onSetupMayGoOn,
    'main_offer.published': onOfferPublished,
    'main_offer.list_saved': onSetupMayGoOn,
    // Design Studio drew a customer's new 5-star review: a post around it for each network, waiting for an OK.
    'socialcontent.review.asked': reviewAsked,
  },
  jobs: {
    [WEEKLY_JOB]: readWeekly,
    [MONTHLY_JOB]: findMonthly,
    [NOTES_JOB]: runNotes,
    [CALENDAR_JOB]: runCalendar,
    [PICTURES_JOB]: runPictures,
    [REWRITE_JOB]: runRewrite,
    [TIMES_JOB]: runTimes,
    [SETUP_JOB]: runSetup,
    [RESEARCH_JOB]: runResearch,
    [REVIEW_JOB]: reviewPostsJob,
  },
  // Pictures are made and resized in the worker's own process.
  heavyJobs: [PICTURES_JOB],
  onEnable,
  actions: {
    'socialcontent.niches.suggest': suggestNichesNow,
    'socialcontent.playbook.write': writePlaybookNow,
    'socialcontent.ideas.suggest': suggestIdeasNow,
    [READ_LOOK_ACTION]: readLook,
    [WATCH_ACTION]: watchPost,
    [WRITE_ACTION]: writePostNow,
    [REWRITE_ACTION]: rewritePostNow,
    [REWRITE_MANY_ACTION]: rewriteManyNow,
    [FILL_ACTION]: fillCalendarNow,
    [PICTURE_ACTION]: makePictureNow,
    [REDRAW_ACTION]: redrawPicturesNow,
    [OWN_PHOTO_ACTION]: ownPhotoWordsNow,
    [FROM_PICTURES_ACTION]: fromPicturesNow,
  },
};
