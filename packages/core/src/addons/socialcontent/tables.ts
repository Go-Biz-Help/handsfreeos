/**
 * AI Social Media Content Creator's own tables, in its schema `addon_socialcontent`
 * (supabase/migrations/20261027023800): the Drizzle mirror its server code reads and writes through. Server-only.
 * test/addons/socialcontent-ops.test.ts holds the mirror to the live columns.
 */
import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgSchema,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { users, workspaces } from '@hfos/db/schema';
import type {
  CalendarPlan,
  ContentFormat,
  ContentState,
  FacebookWhere,
  PictureState,
  PictureWay,
  PostedTo,
} from './calendar';
import type { ContentNetwork } from './networks';
import type { LinkPlace } from './links';
import type { DoneWell, OwnNumbers } from './own';
import type { RecentPost, SetupMarks } from './picking';
import type { Angle } from './variety';
import type { OfferList } from '../../main-offer/lists';
import type {
  CreatorState,
  IdeaState,
  NicheState,
  PlaybookSection,
  PostKind,
  PostNotes,
  PostWatched,
  Searches,
  WorkAskedFor,
  WorkKind,
  WorkProgress,
  WorkState,
} from './shapes';
import type { StandoutOn, StandoutWait } from './standouts';

export const addonSocialcontent = pgSchema('addon_socialcontent');

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const workspaceRef = () =>
  uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' });
const userRef = (name: string) => uuid(name).references(() => users.id, { onDelete: 'set null' });

/** One row per business: the networks it studies, and whose computer reads them. */
export const settings = addonSocialcontent.table('settings', {
  workspaceId: uuid('workspace_id')
    .primaryKey()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  networks: text('networks').array().notNull().$type<ContentNetwork[]>().default(['instagram']),
  readerUserId: userRef('reader_user_id'),
  watchVideos: boolean('watch_videos').notNull().default(false),
  readerSeenAt: ts('reader_seen_at'),
  readerVersion: text('reader_version'),
  plan: jsonb('plan').notNull().$type<CalendarPlan>().default({}),
  facebookPage: text('facebook_page'),
  facebookWhere: text('facebook_where')
    .array()
    .notNull()
    .$type<FacebookWhere[]>()
    .default(['profile']),
  filledAt: ts('filled_at'),
  /** Whether the AI fills the calendar on its own (the owner's switch, 11 Nov): off stops it, and any fill under way. */
  autoFill: boolean('auto_fill').notNull().default(true),
  /** Whether it picks niches and creators on its own (decisions 29 and 30): on until an owner or admin turns it off. */
  autoPick: boolean('auto_pick').notNull().default(true),
  /** The steps of setting itself up it has taken (decision 28; `SetupMarks`). */
  setup: jsonb('setup').notNull().$type<SetupMarks>().default({}),
  /** The business's link for its posts, and where it goes on each network (the owner, 24 Nov; `links.ts`). */
  link: text('link'),
  linkPlaces: jsonb('link_places')
    .notNull()
    .$type<Partial<Record<string, LinkPlace>>>()
    .default({}),
  /**
   * How its pictures look (design tools, part 6; `picture-look.ts`): the logo on them, and the fonts and layouts the
   * design AI may use. Empty is the logo in a corner, the brand kit's font and every layout.
   */
  pictureLook: jsonb('picture_look').notNull().$type<Record<string, unknown>>().default({}),
  /** Whether a new 5-star review becomes a post waiting for an OK (Settings → Posting): on until someone turns it off. */
  reviewPosts: boolean('review_posts').notNull().default(true),
  updatedBy: userRef('updated_by'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

/** What the business's content is about, and niches like it. */
export const niches = addonSocialcontent.table(
  'niches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: workspaceRef(),
    name: text('name').notNull(),
    own: boolean('own').notNull().default(false),
    state: text('state').notNull().$type<NicheState>().default('suggested'),
    why: text('why'),
    searches: jsonb('searches').notNull().$type<Searches>().default({}),
    addedBy: userRef('added_by'),
    decidedBy: userRef('decided_by'),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [unique().on(t.workspaceId, t.id)],
);

/** People outside the business whose posts it studies. */
export const creators = addonSocialcontent.table(
  'creators',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: workspaceRef(),
    network: text('network').notNull().$type<ContentNetwork>(),
    handle: text('handle').notNull(),
    name: text('name'),
    link: text('link').notNull(),
    bio: text('bio'),
    followers: integer('followers'),
    lastPostAt: ts('last_post_at'),
    nicheId: uuid('niche_id'),
    state: text('state').notNull().$type<CreatorState>().default('suggested'),
    foundBy: text('found_by').notNull().$type<'search' | 'person'>(),
    addedBy: userRef('added_by'),
    decidedBy: userRef('decided_by'),
    why: text('why'),
    profileReadAt: ts('profile_read_at'),
    postsReadAt: ts('posts_read_at'),
    postsCount: integer('posts_count').notNull().default(0),
    standoutsCount: integer('standouts_count').notNull().default(0),
    /** Who ticked or skipped them: the AI or a person (decision 31). */
    pickedBy: text('picked_by').$type<'ai' | 'person'>(),
    /** How close the AI found them to what the business does, 0 to 10, and why (decision 30). */
    match: smallint('match'),
    matchWhy: text('match_why'),
    matchedAt: ts('matched_at'),
    /** Likes and comments for their followers, the middle of their latest posts'. */
    engagement: numeric('engagement', { precision: 9, scale: 6, mode: 'number' }),
    /** Their latest posts as their profile showed them (`RecentPost`); null until read with them. */
    recent: jsonb('recent').$type<RecentPost[]>(),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [unique().on(t.workspaceId, t.id), unique().on(t.workspaceId, t.network, t.handle)],
);

/** A studied creator's posts, with their numbers and whether each stands out. */
export const posts = addonSocialcontent.table(
  'posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: workspaceRef(),
    creatorId: uuid('creator_id').notNull(),
    postKey: text('post_key').notNull(),
    link: text('link').notNull(),
    postedAt: ts('posted_at').notNull(),
    kind: text('kind').notNull().$type<PostKind>().default('other'),
    caption: text('caption'),
    views: integer('views'),
    likes: integer('likes'),
    comments: integer('comments'),
    shares: integer('shares'),
    seconds: integer('seconds'),
    pinned: boolean('pinned').notNull().default(false),
    viewsTimes: numeric('views_times', { precision: 8, scale: 2, mode: 'number' }),
    engagementTimes: numeric('engagement_times', { precision: 8, scale: 2, mode: 'number' }),
    standout: boolean('standout').notNull().default(false),
    standoutOn: text('standout_on').$type<StandoutOn>(),
    waiting: text('waiting').$type<StandoutWait>(),
    notes: jsonb('notes').$type<PostNotes>(),
    notedAt: ts('noted_at'),
    watched: jsonb('watched').$type<PostWatched>(),
    watchedAt: ts('watched_at'),
    readAt: ts('read_at').notNull().defaultNow(),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [unique().on(t.workspaceId, t.id), unique().on(t.workspaceId, t.creatorId, t.postKey)],
);

/** What the business's reading computer is asked to do. */
export const work = addonSocialcontent.table(
  'work',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: workspaceRef(),
    kind: text('kind').notNull().$type<WorkKind>(),
    network: text('network').notNull().$type<ContentNetwork>(),
    nicheId: uuid('niche_id'),
    creatorId: uuid('creator_id'),
    postId: uuid('post_id'),
    since: ts('since'),
    state: text('state').notNull().$type<WorkState>().default('waiting'),
    askedFor: text('asked_for').notNull().$type<WorkAskedFor>(),
    askedBy: userRef('asked_by'),
    takenBy: userRef('taken_by'),
    takenAt: ts('taken_at'),
    finishedAt: ts('finished_at'),
    failure: text('failure'),
    doneCount: integer('done_count'),
    progress: jsonb('progress').$type<WorkProgress>(),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [unique().on(t.workspaceId, t.id)],
);

/** One per business: the patterns across its noted standouts. */
export const playbook = addonSocialcontent.table('playbook', {
  workspaceId: uuid('workspace_id')
    .primaryKey()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  summary: text('summary'),
  sections: jsonb('sections').notNull().$type<PlaybookSection[]>().default([]),
  standouts: integer('standouts').notNull().default(0),
  writtenAt: ts('written_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

/** Posts the AI suggests the business makes. */
export const ideas = addonSocialcontent.table(
  'ideas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: workspaceRef(),
    title: text('title').notNull(),
    hook: text('hook'),
    format: text('format'),
    network: text('network').$type<ContentNetwork>(),
    outline: text('outline'),
    why: text('why'),
    basedOn: uuid('based_on').array().notNull().default([]),
    /** Its kind in the weekly mix and the line from the lists it's about (decisions 34 to 36). */
    angle: text('angle').$type<Angle>(),
    topicList: text('topic_list').$type<OfferList>(),
    topic: text('topic'),
    /** Where an idea found online came from. */
    sourceUrl: text('source_url'),
    sourceName: text('source_name'),
    state: text('state').notNull().$type<IdeaState>().default('new'),
    decidedBy: userRef('decided_by'),
    decidedAt: ts('decided_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [unique().on(t.workspaceId, t.id)],
);

/**
 * The business's own posts (part 8): one row for each Social post record, with what the add-on keeps about it. The
 * record holds its title (the record's name) and its pictures (core files on the record, in `fileIds` order).
 */
export const content = addonSocialcontent.table(
  'content',
  {
    recordId: uuid('record_id').primaryKey(),
    workspaceId: workspaceRef(),
    ideaId: uuid('idea_id'),
    network: text('network').notNull().$type<ContentNetwork>(),
    format: text('format').notNull().$type<ContentFormat>().default('photo'),
    words: text('words').notNull().default(''),
    hook: text('hook'),
    hashtags: text('hashtags').array().notNull().default([]),
    /** Threads and X (decision 41): the posts under the first in a chain, in order. */
    chain: text('chain').array().notNull().default([]),
    slides: jsonb('slides').notNull().$type<{ heading: string; body: string }[]>().default([]),
    script: jsonb('script').$type<{ lines: string[]; shots: string[] }>(),
    picture: text('picture'),
    pictureWay: text('picture_way').notNull().$type<PictureWay>().default('design'),
    pictureState: text('picture_state').notNull().$type<PictureState>().default('none'),
    pictureFailure: text('picture_failure'),
    design: jsonb('design').$type<Record<string, unknown>>(),
    fileIds: uuid('file_ids').array().notNull().default([]),
    facebookWhere: text('facebook_where').array().notNull().$type<FacebookWhere[]>().default([]),
    state: text('state').notNull().$type<ContentState>().default('draft'),
    postAt: ts('post_at'),
    approvedBy: userRef('approved_by'),
    approvedAt: ts('approved_at'),
    postedAt: ts('posted_at'),
    postLink: text('post_link'),
    failure: text('failure'),
    madeBy: text('made_by').notNull().$type<'ai' | 'person'>().default('ai'),
    /**
     * Its kind in the weekly mix and the line from the lists it's about (decisions 34 to 36). An AI draft with no kind
     * was written before them, and is written again (decision 37).
     */
    angle: text('angle').$type<Angle>(),
    topicList: text('topic_list').$type<OfferList>(),
    topic: text('topic'),
    /** Who set its time: the AI, writing it into the plan's place (AI picks may move it), or a person (decision 27). */
    placedBy: text('placed_by').notNull().$type<'ai' | 'person'>().default('ai'),
    postingAt: ts('posting_at'),
    postedTo: jsonb('posted_to').notNull().$type<PostedTo[]>().default([]),
    numbers: jsonb('numbers').notNull().$type<OwnNumbers>().default({}),
    checksDueAt: ts('checks_due_at'),
    doneWell: jsonb('done_well').$type<DoneWell>(),
    /**
     * Hidden from the Calendar but kept under its Hidden filter (the owner, 15 Nov); one not up yet is skipped too, so
     * it never goes up while hidden.
     */
    hiddenAt: ts('hidden_at'),
    /**
     * Check if it posted (the owner, 15 Nov): when the reading computer next looks on the network for a post that
     * didn't post, when it last looked and didn't find it everywhere, and why it couldn't look.
     */
    lookDueAt: ts('look_due_at'),
    lookedAt: ts('looked_at'),
    lookFailure: text('look_failure'),
    /**
     * Whether a person asked for the look (Check if it posted, the owner, 18 Nov): its window then comes in front right
     * away, as a Check's does; a look on its own comes in front only while they're away (docs/outreach.md, decision 120).
     */
    lookAsked: boolean('look_asked').notNull().default(false),
    /** Where its link goes, when its words point people to the business's link; null when it carries none. */
    linkPlace: text('link_place').$type<LinkPlace>(),
    /**
     * The 5-star review it was made from (docs/socialcontent.md, "Posts from 5-star reviews"): one post a review on a
     * network, held by a unique index, so a job tried again never writes a second.
     */
    fromReview: uuid('from_review'),
    createdBy: userRef('created_by'),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [unique().on(t.workspaceId, t.recordId)],
);

export const SOCIALCONTENT_TABLES = {
  settings,
  niches,
  creators,
  posts,
  work,
  playbook,
  ideas,
  content,
} as const;
