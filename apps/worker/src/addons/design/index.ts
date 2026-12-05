/**
 * Design Studio in the worker (docs/addon-architecture.md): what it does when something happens in a business, its own
 * jobs, and what it does as it arrives, turns on or off and leaves. The worker hands it work only while it's on,
 * and everything it does through the kernel (with `ctx.actor`) is refused the moment it's turned off.
 *
 * Every hook must be safe to run again: a hook that throws is retried, and the move isn't finished until it
 * succeeds. Declare in the manifest what's here: `events.consumes` for each subscriber, `jobs` for each job,
 * `resources` for what it makes at a provider (and then `releaseResource`).
 */
import { brandFollow } from '@hfos/core/addons/design/ops/commands';
import { catalogAddon, executeCommand } from '@hfos/core/server';
import type { AddonScopeContext, AddonWorkerModule } from '../types';
import {
  AI_PICTURE_JOB,
  aiPictureAsked,
  aiPictureJob,
  PICTURES_CAN_ACTION,
  picturesCanNow,
} from './aipictures';
import { DRAW_JOB, drawFileJob, fileAsked, pictureAsked } from './files';
import { drawPageNow, PAGE_DRAW_ACTION } from './phone';
import { PHOTOS_ACTION, photoUsed, searchPhotosNow } from './photos';
import {
  keepStockNow,
  MUSIC_ACTION,
  searchMusicNow,
  searchVideosNow,
  STOCK_KEEP_ACTION,
  VIDEO_CATEGORIES_ACTION,
  videoCategoriesNow,
  VIDEOS_ACTION,
} from './stock';
import { reviewMade, reviewReceived, wantsReview } from './review';
import { WORDS_ACTION, writeWordsNow } from './words';

/**
 * Brings every design that follows the brand kit up to the kit as it is now (docs/designstudio.md, "Following the
 * brand kit"). Safe to run again: a design already up to date is left exactly as it is.
 */
async function followBrand(ctx: AddonScopeContext): Promise<void> {
  await executeCommand(
    ctx.db,
    brandFollow,
    { workspaceId: ctx.scope.workspaceId },
    ctx.actor,
    ctx.meta,
  );
}

export const designAddonWorker: AddonWorkerModule = {
  manifest: catalogAddon('design'),
  subscribers: {
    // The brand kit changed: a new logo, color or font.
    'look.changed': followBrand,
    // Someone put a design on a customer: its file is drawn in a job of its own.
    'design.file.asked': fileAsked,
    // Someone asked for a design in Your pictures: the page is drawn in a job of its own.
    'design.picture.asked': pictureAsked,
    // A design gained a free stock photo: the photo library is told, as its rules ask.
    'design.photo.used': photoUsed,
    // Someone asked the AI for a picture, or for a background taken away: made in a job of its own.
    'design.aipicture.asked': aiPictureAsked,
    // A customer's new 5-star review: drawn on the Customer review template when Content Creator wants posts from it.
    'review.received': reviewReceived,
    // The review was drawn: its pages are kept in Your pictures and handed to Content Creator, in a job of their own.
    'design.review.made': reviewMade,
  },
  // Most reviews aren't 5 stars left for everyone: those queue no job.
  wants: { 'review.received': wantsReview },
  jobs: { [DRAW_JOB]: drawFileJob, [AI_PICTURE_JOB]: aiPictureJob },
  // Drawing is done in the worker's own process: one at a time, beside the other heavy kinds.
  heavyJobs: [DRAW_JOB],
  // Nothing is heard while it's off, so the kit may have changed since: catch up as it comes back on.
  onEnable: followBrand,
  // What a person asks for from the editor, answered while they wait: AI words, free photos, free videos and music
  // (a search, and one brought in as the design's own copy), and what AI pictures are set up here. And what a phone
  // asks for, since it can't draw a design itself: a page as a picture.
  actions: {
    [WORDS_ACTION]: writeWordsNow,
    [PHOTOS_ACTION]: searchPhotosNow,
    [VIDEOS_ACTION]: searchVideosNow,
    [VIDEO_CATEGORIES_ACTION]: videoCategoriesNow,
    [MUSIC_ACTION]: searchMusicNow,
    [STOCK_KEEP_ACTION]: keepStockNow,
    [PICTURES_CAN_ACTION]: picturesCanNow,
    [PAGE_DRAW_ACTION]: drawPageNow,
  },
};
