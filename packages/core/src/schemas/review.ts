/**
 * What customers said in public (M16).
 *
 * Google has stars and Facebook has a thumb, and the shapes here keep them apart on purpose: a made-up four
 * stars beside a real four stars is worse than an honest "recommended".
 */
import { z } from 'zod';
import { FormDesign } from '../forms/design';
import { isoDateTime, uuid } from './common';

/** A place reviews are read from. */
export const reviewProvider = z.enum(['google', 'facebook']);
export type ReviewProviderName = z.infer<typeof reviewProvider>;
/** Where a review lives: a connected place, or the business's own review page (`own`). */
export const reviewSource = z.enum(['google', 'facebook', 'own']);
export type ReviewSourceName = z.infer<typeof reviewSource>;

/** Why a review on the business's own page is kept off its website. */
export const reviewHiddenReason = z.enum([
  'spam',
  'rude',
  'not_about_us',
  'private_info',
  'not_a_customer',
]);
export type ReviewHiddenReasonName = z.infer<typeof reviewHiddenReason>;

export const ReviewConnectInput = z.object({
  workspaceId: uuid,
  provider: reviewProvider,
});
export const ReviewConnectOutput = z.object({ connectionId: uuid, state: z.string() });

/** The worker, once somebody has signed in and chosen which place. */
export const ReviewActivateInput = z.object({
  workspaceId: uuid,
  connectionId: uuid,
  externalAccountId: z.string().min(1).max(200),
  displayName: z.string().max(200).nullable().default(null),
  publicUrl: z.string().max(500).nullable().default(null),
  /** Google's "write a review" link for the place, when it gives one. */
  reviewUrl: z.string().max(500).nullable().default(null),
  scopes: z.array(z.string().max(120)).max(50).default([]),
});
export const ReviewConnectionOutput = z.object({ connectionId: uuid });

export const ReviewFailInput = z.object({
  workspaceId: uuid,
  connectionId: uuid,
  reason: z.string().max(2000),
  /** True when only a person can fix it, which is every sign-in that stopped working. */
  needsPerson: z.boolean().default(true),
});

export const ReviewDisconnectInput = z.object({ workspaceId: uuid, connectionId: uuid });
export const ReviewSyncNowInput = z.object({ workspaceId: uuid, connectionId: uuid });

export const ReviewReplyInput = z.object({
  workspaceId: uuid,
  reviewId: uuid,
  body: z.string().trim().min(1, 'Write a reply.').max(4000),
});
export const ReviewReplyOutput = z.object({ reviewId: uuid });

/** Dismiss: the drafted answer goes, and the review waits for an answer as before. */
export const ReviewDismissDraftInput = z.object({ workspaceId: uuid, reviewId: uuid });
/** The worker: an answer the AI drafted, kept beside the review for a person to post, change or dismiss. */
export const ReviewSaveDraftInput = z.object({
  workspaceId: uuid,
  reviewId: uuid,
  body: z.string().trim().min(1).max(4000),
});
export const ReviewDraftOutput = z.object({ reviewId: uuid, saved: z.boolean() });
/** The worker: a review it just read from Google or Facebook, told to whatever hears of new reviews. */
export const ReviewArrivedInput = z.object({ workspaceId: uuid, reviewId: uuid });
export const ReviewArrivedOutput = z.object({ reviewId: uuid, told: z.boolean() });
/** Reviews → Answer drafts: whether new public reviews get an answer drafted. */
export const ReviewSetAnswerDraftsInput = z.object({ workspaceId: uuid, on: z.boolean() });
export const ReviewSetAnswerDraftsOutput = z.object({ on: z.boolean() });

/**
 * What a customer said on the business's own review page (/r/<site>), as the worker hands it over. Their stars,
 * their words, the name to show, and whether it's for everyone (`shared`) or told privately.
 */
export const ReviewSubmitOwnInput = z.object({
  workspaceId: uuid,
  rating: z.int().min(1).max(5),
  body: z.string().trim().max(5000).nullable().default(null),
  authorName: z.string().trim().max(120).nullable().default(null),
  /** False: told privately, for the business alone. */
  shared: z.boolean().default(true),
  contactEmail: z.string().trim().max(320).nullable().default(null),
  contactPhone: z.string().trim().max(40).nullable().default(null),
  /** The ask it came through (its personal link): a real customer, and the ask's outcome. */
  askId: uuid.nullable().default(null),
});
export const ReviewSubmitOwnOutput = z.object({ reviewId: uuid });

export const ReviewHideInput = z.object({
  workspaceId: uuid,
  reviewId: uuid,
  reason: reviewHiddenReason,
});
export const ReviewShowInput = z.object({ workspaceId: uuid, reviewId: uuid });
export const ReviewVisibilityOutput = z.object({ reviewId: uuid });

export const ReviewListInput = z.object({
  workspaceId: uuid,
  /** Only the ones nobody has answered, which is the list a business actually works through. */
  unansweredOnly: z.boolean().default(false),
  /** Only what customers told the business privately on its own page. */
  privateOnly: z.boolean().default(false),
  provider: reviewSource.optional(),
  limit: z.int().min(1).max(100).default(50),
  /** Older than this, for the next page. */
  before: isoDateTime.optional(),
});

export const ReviewRow = z.object({
  id: uuid,
  provider: reviewSource,
  authorName: z.string().nullable(),
  authorPhotoUrl: z.string().nullable(),
  /** Google's stars, or null where there are none to have. */
  rating: z.number().int().min(1).max(5).nullable(),
  /** Facebook's thumb, or null where the stars say it. */
  sentiment: z.enum(['positive', 'negative']).nullable(),
  body: z.string().nullable(),
  postedAt: isoDateTime,
  url: z.string().nullable(),
  personId: uuid.nullable(),
  replyBody: z.string().nullable(),
  replyPostedAt: isoDateTime.nullable(),
  /** False where the provider will not let an app answer; the screen offers a link out instead. */
  canReply: z.boolean(),
  /** False: told privately on the business's own page. Never on a website, and not in the average. */
  shared: z.boolean(),
  /** How to get back to them, as given on the business's own page. */
  contactEmail: z.string().nullable(),
  contactPhone: z.string().nullable(),
  /** Kept off the business's website, with why. */
  hiddenAt: isoDateTime.nullable(),
  hiddenReason: reviewHiddenReason.nullable(),
  /** An answer the AI drafted in the business's voice, waiting for a person to post it; null when there's none. */
  replyDraft: z.string().nullable(),
});

export const ReviewConnectionRow = z.object({
  id: uuid,
  provider: reviewProvider,
  status: z.enum(['pending', 'connected', 'needs_attention', 'disconnected']),
  displayName: z.string().nullable(),
  publicUrl: z.string().nullable(),
  lastSyncedAt: isoDateTime.nullable(),
  lastError: z.string().nullable(),
});

export const ReviewListOutput = z.object({
  reviews: z.array(ReviewRow),
  connections: z.array(ReviewConnectionRow),
  /** What the whole of it looks like: the average where there are stars, and how many are unanswered. */
  summary: z.object({
    total: z.number().int(),
    averageRating: z.number().nullable(),
    recommended: z.number().int(),
    notRecommended: z.number().int(),
    unanswered: z.number().int(),
    /** What customers told the business privately on its own page. */
    privateFeedback: z.number().int(),
    /** Unanswered public ones with an answer drafted, waiting for a person's OK. */
    drafted: z.number().int(),
  }),
  /** Whether new public reviews get an answer drafted (on to start). */
  answerDrafts: z.boolean(),
  /** The business's own review page, /r/<site>, on its pages' address; null until it has a name for its pages. */
  page: z
    .object({
      site: z.string(),
      /** Google's "leave a review" link the page offers everyone (Settings → Workspace), or null. */
      googleLink: z.string().nullable(),
    })
    .nullable(),
});

// ---------- asking for reviews (part 2) ----------

/** The moments a business can have customers asked for a review after. */
export const reviewAskMoment = z.enum([
  'appointment_completed',
  'invoice_paid',
  'order_done',
  'lead_won',
]);
export type ReviewAskMomentName = z.infer<typeof reviewAskMoment>;
/** Where an ask came from: one of the moments, or a person pressing Ask for a review. */
export const reviewAskSource = z.enum([...reviewAskMoment.options, 'by_hand']);
export type ReviewAskSourceName = z.infer<typeof reviewAskSource>;
/** What came of an ask: a review on the business's page, a trip to Google, or something told privately. */
export const reviewAskOutcome = z.enum(['posted', 'google', 'private']);
export type ReviewAskOutcomeName = z.infer<typeof reviewAskOutcome>;

/** The shortest and longest wait after a moment before the ask goes. */
export const REVIEW_ASK_DELAY_MIN = 15;
export const REVIEW_ASK_DELAY_MAX = 7 * 24 * 60;

/** Reviews → Ask for reviews. */
export const ReviewAskSettings = z.object({
  /** Off to start: nobody is asked until the business says so. */
  on: z.boolean(),
  moments: z.array(reviewAskMoment).max(4),
  /** How long after the moment, in minutes. */
  delayMinutes: z.int().min(REVIEW_ASK_DELAY_MIN).max(REVIEW_ASK_DELAY_MAX),
  /** One reminder 3 days later to someone who hasn't opened it. */
  reminder: z.boolean(),
});
export type ReviewAskSettingsShape = z.infer<typeof ReviewAskSettings>;

export const ReviewAskSaveSettingsInput = z.object({
  workspaceId: uuid,
  settings: ReviewAskSettings,
});
export const ReviewAskSettingsOutput = z.object({ settings: ReviewAskSettings });

export const ReviewAskGetInput = z.object({ workspaceId: uuid });
export const ReviewAskRow = z.object({
  id: uuid,
  personId: uuid,
  personName: z.string(),
  moment: reviewAskSource,
  status: z.enum(['waiting', 'sent', 'skipped']),
  dueAt: isoDateTime,
  channel: z.enum(['sms', 'email']).nullable(),
  skipReason: z.string().nullable(),
  sentAt: isoDateTime.nullable(),
  openedAt: isoDateTime.nullable(),
  remindedAt: isoDateTime.nullable(),
  outcome: reviewAskOutcome.nullable(),
});
export const ReviewAskGetOutput = z.object({
  settings: ReviewAskSettings,
  /** The last 30 days: how many went out, were opened, and what came of them. */
  last30: z.object({
    sent: z.number().int(),
    opened: z.number().int(),
    reviewed: z.number().int(),
  }),
  /** The newest asks, waiting ones first. */
  recent: z.array(ReviewAskRow),
  /** Why none can go yet: no address for the review page. Null when they can. */
  blocked: z.enum(['no_review_page']).nullable(),
});

/** Reviews → Ask for a review, on a customer's page: one now, by hand. */
export const ReviewAskSendInput = z.object({ workspaceId: uuid, personId: uuid });
export const ReviewAskSendOutput = z.object({ askId: uuid });

/** The worker, from one of the moments: an ask armed for later, or why not. */
export const ReviewAskArmInput = z.object({
  workspaceId: uuid,
  moment: reviewAskMoment,
  sourceId: uuid,
  personId: uuid,
  /** When the moment happened: the wait counts from here. */
  at: isoDateTime,
});
export const ReviewAskArmOutput = z.object({
  askId: uuid.nullable(),
  /** Why nobody was asked: asking is off, that moment is off, asked lately, already reviewed, no way to reach. */
  skipped: z.string().nullable(),
});

/** The worker: what happened when it went, or its reminder did. */
export const ReviewAskRecordInput = z.object({
  workspaceId: uuid,
  askId: uuid,
  result: z.enum(['sent', 'skipped', 'reminded']),
  channel: z.enum(['sms', 'email']).nullable().default(null),
  messageId: uuid.nullable().default(null),
  reason: z.string().max(200).nullable().default(null),
});
/** The worker, from the review page: its personal link was opened, or they went on to Google. */
export const ReviewAskNoteInput = z.object({
  workspaceId: uuid,
  askId: uuid,
  what: z.enum(['opened', 'google']),
});
export const ReviewAskOutput = z.object({ askId: uuid });

// ---------- reviews on the business's website (part 4) ----------

export const reviewWidgetLayout = z.enum([
  'grid',
  'carousel',
  'list',
  'badge',
  'spotlight',
  // In a corner of every page of the site, rather than in one spot: core's reviews/widgets.ts.
  'floating',
  'popup',
]);
export type ReviewWidgetLayoutName = z.infer<typeof reviewWidgetLayout>;
export const reviewWidgetCorner = z.enum(['left', 'right']);
export type ReviewWidgetCornerName = z.infer<typeof reviewWidgetCorner>;
export const REVIEW_WIDGET_MAX_COUNT = 50;
export const REVIEW_WIDGET_MAX_PINNED = 20;
export const REVIEW_WIDGET_MAX_KEYWORDS = 10;

/** What a layout shows, and how: everything Reviews → On your website sets but its name. */
export const ReviewWidgetSettings = z.object({
  layout: reviewWidgetLayout,
  /** Which sources it shows: Google, Facebook, the business's own page. At least one. */
  sources: z
    .array(reviewSource)
    .min(1, { error: 'Pick at least one place the reviews come from.' })
    .max(3),
  /** At least this many stars. The average and count it shows stay the true ones (the owner, 2026-12-04). */
  minStars: z.int().min(1).max(5),
  /** Only reviews with words, not stars alone. */
  wordsOnly: z.boolean(),
  /** How many it shows at most. */
  maxCount: z.int().min(1).max(REVIEW_WIDGET_MAX_COUNT),
  /** Reviews picked to show first, in this order. */
  pinned: z.array(uuid).max(REVIEW_WIDGET_MAX_PINNED),
  /** Only reviews that mention one of these words or a team member's name; empty for any. */
  keywords: z
    .array(
      z
        .string()
        .trim()
        .min(1, { error: 'A word to look for can’t be empty.' })
        .max(40, { error: 'Keep each word to look for under 40 letters.' }),
    )
    .max(REVIEW_WIDGET_MAX_KEYWORDS, {
      error: `Look for ${REVIEW_WIDGET_MAX_KEYWORDS} words or names at most.`,
    }),
  /** Which corner a floating badge or a pop-up sits in. */
  corner: reviewWidgetCorner,
  /** A Leave a review button, to the business's own review page. */
  leaveReview: z.boolean(),
  /** A form's design; null follows the business's colour and brand kit. */
  design: FormDesign.nullable(),
  /** The sites it may show on, typed any way; kept as exact addresses with their www twins. */
  embedOrigins: z.array(z.string().trim().max(300)).max(10),
});
export type ReviewWidgetSettingsShape = z.infer<typeof ReviewWidgetSettings>;

export const ReviewWidgetCreateInput = z.object({
  workspaceId: uuid,
  name: z
    .string()
    .trim()
    .min(1, { error: 'Give it a name.' })
    .max(80)
    .default('Reviews on my website'),
  layout: reviewWidgetLayout.default('grid'),
});
export const ReviewWidgetUpdateInput = z.object({
  workspaceId: uuid,
  widgetId: uuid,
  name: z.string().trim().min(1, { error: 'Give it a name.' }).max(80).optional(),
  settings: ReviewWidgetSettings.partial().prefault({}),
});
export const ReviewWidgetArchiveInput = z.object({
  workspaceId: uuid,
  widgetId: uuid,
  /** False puts it back. */
  archived: z.boolean().default(true),
});
export const ReviewWidgetOutput = z.object({ widgetId: uuid });

/** How often a layout showed on a website and was clicked through, over the last 30 days. */
export const ReviewWidgetSeen = z.object({
  views: z.number().int(),
  clicks: z.number().int(),
});
export const REVIEW_WIDGET_SEEN_DAYS = 30;

export const ReviewWidgetRow = ReviewWidgetSettings.extend({
  id: uuid,
  name: z.string(),
  archivedAt: isoDateTime.nullable(),
  updatedAt: isoDateTime,
  seen: ReviewWidgetSeen,
});
export const ReviewWidgetListInput = z.object({ workspaceId: uuid });
export const ReviewWidgetListOutput = z.object({ widgets: z.array(ReviewWidgetRow) });

/** One review as a layout can show it: never private feedback, and never contact details. */
export const ReviewWidgetReview = z.object({
  id: uuid,
  provider: reviewSource,
  authorName: z.string().nullable(),
  authorPhotoUrl: z.string().nullable(),
  rating: z.number().int().nullable(),
  sentiment: z.enum(['positive', 'negative']).nullable(),
  body: z.string().nullable(),
  postedAt: isoDateTime,
  url: z.string().nullable(),
  replyBody: z.string().nullable(),
  /** Hidden from the website: the editor shows it greyed, the website never gets it. */
  hidden: z.boolean(),
});
/** Per source: what its average and count are worked out from. */
export const ReviewWidgetSourceTotals = z.object({
  starSum: z.number().int(),
  starred: z.number().int(),
  recommended: z.number().int(),
  notRecommended: z.number().int(),
});
export const ReviewWidgetGetInput = z.object({ workspaceId: uuid, widgetId: uuid });
export const ReviewWidgetGetOutput = z.object({
  widget: ReviewWidgetRow,
  /** The newest public reviews it could show, for the preview and for picking ones to go first. */
  candidates: z.array(ReviewWidgetReview),
  totals: z.record(reviewSource, ReviewWidgetSourceTotals),
  /** The business's pages' name, for the snippet and the Leave a review button; null until it has one. */
  site: z.string().nullable(),
});
