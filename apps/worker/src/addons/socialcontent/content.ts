/**
 * The business's own posts and their calendar, in the worker (HANDSFREEOS_CONTENT_CREATOR_IMPLEMENTATION_PLAN.md,
 * part 8, decisions 13 to 20; docs/socialcontent.md, "Making posts").
 *
 * - **Write a post** (`socialcontent.content.write`) for a network, from an idea or a few words: the AI writes it
 *   from the Playbook and what HandsFreeOS knows about the business, and it's kept as a Social post waiting for an
 *   OK, on the next open day in the plan for that network unless a day is given. **Write it again**
 *   (`socialcontent.content.rewrite`) writes one over, which takes its OK back.
 * - **Fill the calendar** (`socialcontent.calendar.fill`) queues `socialcontent.calendar`, which writes a post for
 *   each open day in the plan over the next two weeks, a few at a time, from saved ideas first, then new ones, then
 *   the Playbook alone; then it runs again a week later on its own (decision 18).
 * - **Its pictures** (`socialcontent.content.picture`, and on their own after a post is written) are made in
 *   `socialcontent.pictures` (decision 14): a picture with words on it is designed by the AI and drawn here
 *   (./draw.ts); a photo-style one is made by OpenAI's image model (../../pictures.ts) and charged as `ai.image`.
 *   The person's own photos they add themselves, on the web; one of Your pictures goes on a post with
 *   `socialcontent.content.from_pictures`, which keeps a copy among its files.
 *
 * Nothing here posts anything: posting through the extension comes in parts 9 and 10, and only OK'd posts go.
 */
import { randomUUID } from 'node:crypto';
import {
  CALENDAR,
  canRewrite,
  firstPlannedNetwork,
  hasPictures,
  INSTAGRAM_PICTURE_SHAPE,
  isPostingNetwork,
  PICTURE_SIZES,
  pictureShapeOf,
  planOf,
  POSTING_NETWORKS,
  REWRITE_GAP_MS,
  type ContentFormat,
  type ContentState,
  type PictureShape,
  type PostingNetwork,
} from '@hfos/core/addons/socialcontent/calendar';
import { movesFor, openSlots as planSlots } from '@hfos/core/addons/socialcontent/schedule';
import {
  contentRetime,
  learnedTimesOf,
  postsOnCalendar,
} from '@hfos/core/addons/socialcontent/ops/schedule';
import {
  calendarFilled,
  contentPictured,
  contentPut,
} from '@hfos/core/addons/socialcontent/ops/worker';
import {
  checkedDesign,
  checkedPost,
  designOf,
  designChoices,
  DesignAnswer,
  designPrompt,
  designSchemaFor,
  designSystemFor,
  photoPromptFor,
  POST_LIMITS,
  WRITE_SCHEMA,
  WRITE_SYSTEM,
  WriteAnswer,
  writePrompt,
  type Design,
  type WriteInput,
  type LinkForPost,
  type WrittenPost,
} from '@hfos/core/addons/socialcontent/posts-ai';
import type { AiContent } from '@hfos/ai';
import {
  ContentRedrawInput,
  ContentRewriteManyInput,
  type ContentPicturedInput,
} from '@hfos/core/addons/socialcontent/content-shapes';
import {
  designAllowedOf,
  logoOnPage,
  ownPhotoOf,
  photoFileOf,
  pictureLookOf,
  pictureWordsOf,
  type PictureLook,
} from '@hfos/core/addons/socialcontent/picture-look';
import { SOCIALCONTENT_WORDS as W } from '@hfos/core/addons/socialcontent/words';
import { isLinkPlace, linkPlacesOf } from '@hfos/core/addons/socialcontent/links';
import {
  CHECKS,
  checkedPictureCheck,
  fitsGraphic,
  designProblems,
  fixAsk,
  graphicDue,
  graphicPromptFor,
  photoFixAsk,
  PICTURE_CHECK_SCHEMA,
  PICTURE_CHECK_VERSION,
  PICTURE_CHECK_SYSTEM,
  PictureCheckAnswer,
  graphicToCheck,
  logoPagesOf,
  pageToCheck,
  pictureCheckPrompt,
  withCutWords,
  withoutPhotoProblems,
  type PageToCheck,
  type GraphicTry,
  type PictureCheck,
} from '@hfos/core/addons/socialcontent/check-ai';
import {
  examplesFor,
  isAngle,
  nextLook,
  planWrites,
  VARIETY,
  type CreatorPost,
  type IdeaToPlan,
  type PlannedWrite,
  type Topic,
} from '@hfos/core/addons/socialcontent/variety';
import { PlaybookSection } from '@hfos/core/addons/socialcontent/shapes';
import {
  aiImageUsageKey,
  executeCommand,
  fileStore,
  HfosError,
  LOOK_BUCKET,
  LOOK_DEFAULT_COLOR,
  lookOf,
  PICTURE_BUCKET,
  storedFilePath,
  walletRefusal,
  walletRoom,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import sharp from 'sharp';
import { z } from 'zod';
import { AiAskError, askStructured } from '../../ai/ask';
import { readFileBytes } from '../../files/read';
import { assertInWorkspace } from '../../handlers/file-removed';
import { chargeUsage } from '../../money/wallet';
import { PictureError } from '../../pictures';
import { scheduleAddonJob } from '../queue';
import { businessText, listsAllFilled, listsHere, offerIsLive, requireLiveOffer } from './business';
import { drawDesign, stampLogo, type Drawn, type LogoOn } from './draw';
import { aiRefusal, suggestIdeas } from './notes';
import { everResearched, queueResearch, researchNow } from './research';
import { aboutOf, creatorPosts, ideasBefore, postsBefore, topicOf, type PostSeen } from './variety';
import type { AddonJobHandler, AddonScopeContext, AddonWorkerAction } from '../types';

export const CALENDAR_JOB = 'socialcontent.calendar';
export const PICTURES_JOB = 'socialcontent.pictures';
export const REWRITE_JOB = 'socialcontent.rewrite';
export const TIMES_JOB = 'socialcontent.times';
export const WRITE_ACTION = 'socialcontent.content.write';
export const REWRITE_ACTION = 'socialcontent.content.rewrite';
export const REWRITE_MANY_ACTION = 'socialcontent.content.rewrite_many';
export const FILL_ACTION = 'socialcontent.calendar.fill';
export const PICTURE_ACTION = 'socialcontent.content.picture';

/** Posts one run of the calendar writes before it carries on in the next, a little later. */
const FILL_PER_RUN = 5;
const SOON_MS = 30_000;
const WEEK_MS = CALENDAR.everyDays * 86_400_000;
/** The AI's limit or the balance ran out: it tries again this much later. */
const LATER_MS = 6 * 3_600_000;

// ------------------------------------------------------------------------------------------------ what it knows

export interface Here {
  readonly timeZone: string;
  readonly businessName: string;
  readonly color: string;
  /** How its pictures look (design tools, part 6): the logo on them, and the fonts and layouts the AI may use. */
  readonly look: PictureLook;
  /** The brand kit's font, which the pictures follow until the business picks its own fonts. */
  readonly kitFont: string | null;
  /** Where the brand kit's logo is, in the `brand` bucket; null when it has none. */
  readonly logoPath: string | null;
  readonly plan: ReturnType<typeof planOf>;
  readonly playbook: WriteInput['playbook'];
  /** Whether it fills the calendar on its own (Settings → Posting, and the Calendar's switch). */
  readonly autoFill: boolean;
}

export async function hereOf(ctx: AddonScopeContext): Promise<Here> {
  return asWorker(ctx.db, ctx.scope, async (tx) => {
    const [w] = await rows<{ timezone: string | null; name: string; settings: unknown }>(
      tx,
      sql`select timezone, name, settings from app.workspaces where id = ${ctx.scope.workspaceId}`,
    );
    const [s] = await rows<{ plan: unknown; auto_fill: boolean; picture_look: unknown }>(
      tx,
      sql`select plan, auto_fill, picture_look from addon_socialcontent.settings where workspace_id = ${ctx.scope.workspaceId}`,
    );
    const [p] = await rows<{ summary: string | null; sections: unknown }>(
      tx,
      sql`select summary, sections from addon_socialcontent.playbook
          where workspace_id = ${ctx.scope.workspaceId} and written_at is not null`,
    );
    const kit = lookOf(w?.settings);
    return {
      timeZone: w?.timezone || 'America/Chicago',
      businessName: w?.name ?? 'the business',
      color: kit.color?.hex ?? LOOK_DEFAULT_COLOR,
      look: pictureLookOf(s?.picture_look),
      kitFont: kit.font?.name ?? null,
      logoPath: kit.logo?.path ?? null,
      plan: planOf(s?.plan),
      autoFill: s?.auto_fill ?? true,
      playbook: p
        ? { summary: p.summary, sections: PlaybookSection.array().catch([]).parse(p.sections) }
        : null,
    };
  });
}

/** The business's link and where it goes on a network, when it has one (the Playbook's Your link). */
async function linkFor(
  ctx: AddonScopeContext,
  network: PostingNetwork,
): Promise<LinkForPost | null> {
  const [s] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ link: string | null; link_places: unknown }>(
      tx,
      sql`select link, link_places from addon_socialcontent.settings where workspace_id = ${ctx.scope.workspaceId}`,
    ),
  );
  return s?.link ? { url: s.link, place: linkPlacesOf(s.link_places)[network] } : null;
}

type IdeaRow = {
  id: string;
  title: string;
  hook: string | null;
  format: string | null;
  network: string | null;
  outline: string | null;
  why: string | null;
  state: string;
  angle: string | null;
  topic_list: string | null;
  topic: string | null;
  source_url: string | null;
  source_name: string | null;
};
const IDEA_COLUMNS = sql`id, title, hook, format, network, outline, why, state, angle, topic_list, topic, source_url,
  source_name`;

async function ideaOf(ctx: AddonScopeContext, ideaId: string): Promise<IdeaRow> {
  const [i] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<IdeaRow>(
      tx,
      sql`select ${IDEA_COLUMNS} from addon_socialcontent.ideas
          where id = ${ideaId}::uuid and workspace_id = ${ctx.scope.workspaceId}`,
    ),
  );
  if (!i)
    throw HfosError.notFound(
      'That idea isn’t there anymore. Refresh the page to see the ones there are.',
    );
  return i;
}

/**
 * The plan's open places ahead, soonest first (decisions 21 and 22): I pick's times, and AI picks' days at the hours
 * it learned (../../../../../packages/core/src/addons/socialcontent/schedule.ts), the same as the Calendar shows.
 */
export async function openSlots(ctx: AddonScopeContext, here: Here) {
  const now = Date.now();
  return asWorker(ctx.db, ctx.scope, async (tx) =>
    planSlots({
      plan: here.plan,
      times: await learnedTimesOf(tx, ctx.scope.workspaceId, here.timeZone),
      taken: await postsOnCalendar(tx, ctx.scope.workspaceId, here.timeZone, now),
      timeZone: here.timeZone,
      now,
    }),
  );
}

// ------------------------------------------------------------------------------------------------ writing

/** The AI writes one post; null when what came back held nothing to keep. */
export async function writeOne(
  ctx: AddonScopeContext,
  input: Omit<WriteInput, 'business' | 'link'> & { readonly business?: string },
): Promise<WrittenPost | null> {
  // The business's link, where it goes on this network (docs/socialcontent.md, "Your link"): the post may point to
  // it; with none, it never mentions one.
  const link = isPostingNetwork(input.network) ? await linkFor(ctx, input.network) : null;
  const { value } = await askStructured(ctx, ctx.scope, {
    system: WRITE_SYSTEM,
    messages: [
      {
        role: 'user',
        content: writePrompt({
          ...input,
          business: input.business ?? (await businessText(ctx)),
          link,
        }),
      },
    ],
    schema: WRITE_SCHEMA,
    zod: WriteAnswer,
    maxTokens: 3000,
    usage: { source: 'addon', addonId: ctx.manifest.id },
  });
  const post = checkedPost(value, input.network, input.angle ?? null, input.look ?? null, link);
  if (!post) return null;
  // Without OpenAI's image model here, a photo-style picture is designed instead.
  return post.pictureWay === 'photo' && !ctx.pictures ? { ...post, pictureWay: 'design' } : post;
}

const ideaForAi = (i: IdeaRow | null): WriteInput['idea'] =>
  i
    ? {
        title: i.title,
        hook: i.hook,
        format: i.format,
        outline: i.outline,
        why: i.why,
        source: i.source_url ? (i.source_name ?? i.source_url) : null,
      }
    : null;

/** An idea's kind and topic, when it has them (decisions 34 to 36). */
const kindOf = (i: IdeaRow | null) => ({
  angle: i && isAngle(i.angle) ? i.angle : null,
  topic: i ? topicOf(i.topic_list, i.topic) : null,
});

/** The last posts the AI sees, so it never repeats a hook (pick 1a). */
export const recentFor = (seen: readonly PostSeen[]) =>
  seen.slice(0, VARIETY.recentShown).map((p) => ({ title: p.title, hook: p.hook }));

/** Keeps a written post, and queues its pictures when the AI makes them. */
async function keep(
  ctx: AddonScopeContext,
  post: WrittenPost,
  opts: {
    readonly network: PostingNetwork;
    readonly postId?: string;
    readonly ideaId?: string | null;
    readonly postAt?: number | null;
    readonly askedBy?: string | null;
    /** A time the person asked for is theirs: AI picks never moves it (decision 27). */
    readonly placedBy?: 'ai' | 'person';
    /** The line from the lists it was written about (decision 34). */
    readonly topic?: Topic | null;
  },
): Promise<string> {
  const { output } = await executeCommand(
    ctx.db,
    contentPut,
    {
      workspaceId: ctx.scope.workspaceId,
      ...(opts.postId ? { postId: opts.postId } : {}),
      network: opts.network,
      ideaId: opts.ideaId ?? null,
      postAt: opts.postAt ? new Date(opts.postAt).toISOString() : null,
      placedBy: opts.placedBy ?? 'ai',
      post: {
        title: post.title,
        format: post.format,
        hook: post.hook,
        words: post.words,
        hashtags: post.hashtags,
        slides: post.slides,
        chain: post.chain,
        script: post.script,
        picture: post.picture,
        pictureWay: post.pictureWay,
        angle: post.angle,
        topic: opts.topic ?? null,
        linkPlace: post.linkPlace,
      },
      askedBy: opts.askedBy ?? null,
    },
    ctx.actor,
    ctx.meta,
  );
  if (hasPictures(post.format) && post.pictureWay !== 'own')
    await queuePictures(ctx, output.postId, {
      way: post.pictureWay,
      prompt: post.photoPrompt,
      ask: null,
    });
  return output.postId;
}

async function queuePictures(
  ctx: AddonScopeContext,
  postId: string,
  p: {
    readonly way: 'design' | 'photo';
    readonly prompt: string | null;
    readonly ask: string | null;
    /** The person's own photo to design the words over (design tools, part 6). */
    readonly own?: string;
  },
): Promise<void> {
  await asWorker(ctx.db, ctx.scope, (tx) =>
    scheduleAddonJob(
      tx,
      { id: ctx.manifest.id, generation: ctx.generation },
      {
        kind: PICTURES_JOB,
        dedupeKey: `${PICTURES_JOB}:${postId}`,
        runAt: new Date(),
        payload: {
          postId,
          way: p.way,
          prompt: p.prompt,
          ask: p.ask,
          ...(p.own ? { own: p.own } : {}),
        },
        workspaceId: ctx.scope.workspaceId,
        organizationId: ctx.scope.organizationId,
      },
      { pullEarlier: true },
    ),
  );
}

const emptyPost = () =>
  HfosError.rule(
    'socialcontent_post_empty',
    502,
    'The AI didn’t write anything usable that time. Try again in a minute.',
  );

const WriteInputShape = z
  .object({
    network: z.enum(POSTING_NETWORKS).optional(),
    /** Several at once (the owner, 14 Nov): a post for each, about the same thing, each written to fit its network. */
    networks: z.array(z.enum(POSTING_NETWORKS)).min(1).max(POSTING_NETWORKS.length).optional(),
    ideaId: z.uuid().optional(),
    ask: z.string().trim().max(POST_LIMITS.ask).optional(),
    postAt: z.iso.datetime().optional(),
  })
  .strict();

export const writePostNow: AddonWorkerAction<z.output<typeof WriteInputShape>> = {
  permission: 'socialcontent.use',
  ai: {
    tool: 'socialcontent_write_own_post',
    description:
      'Have the AI write one of the business’s own posts for Instagram, Facebook, LinkedIn, Threads or X (network), or one for each of several networks about the same thing (networks), each written to fit its network: from a content idea (ideaId), or from a few words of what it should be about (ask), using the Playbook and what HandsFreeOS knows about the business. With neither, the AI picks what to write about on its own, the way Fill the calendar does. Each goes on the next open day in the plan for its network unless postAt is given, and waits for an OK; its picture is made on its own when the AI makes it. Refused until the business’s main offer is live.',
    autonomy: 'auto',
    keywords: ['write a post', 'social post', 'caption', 'content calendar'],
  },
  input: WriteInputShape,
  async run(ctx, input) {
    await requireLiveOffer(ctx);
    const chosen = input.ideaId ? await ideaOf(ctx, input.ideaId) : null;
    const here = await hereOf(ctx);
    const asked = [
      ...new Set([...(input.network ? [input.network] : []), ...(input.networks ?? [])]),
    ];
    const networks: readonly PostingNetwork[] = asked.length
      ? asked
      : [
          (chosen?.network && isPostingNetwork(chosen.network) ? chosen.network : null) ??
            firstPlannedNetwork(here.plan),
        ];
    const first = networks[0]!;
    const seen = await postsBefore(ctx);
    // No idea and no direction (AI on its own, the owner, 14 Nov): planned the way Fill the calendar plans each post,
    // once, so every network's post is about the same thing.
    const planned = chosen || input.ask ? null : await planOne(ctx, first, seen);
    const idea = chosen ?? planned?.idea ?? null;
    // With no Playbook yet, a line from the lists is enough once they're all filled, as when filling (decision 32).
    const fromLists =
      !idea && !input.ask && !here.playbook && planned?.topic ? await listsAllFilled(ctx) : false;
    if (!idea && !input.ask && !here.playbook && !fromLists)
      throw HfosError.rule(
        'socialcontent_nothing_to_write_from',
        409,
        'Say what the post should be about, or pick an idea under Ideas to write it from.',
      );
    const kind = planned ? { angle: planned.angle, topic: planned.topic } : kindOf(idea);
    const business = await businessText(ctx);
    const examples = examplesFor(
      [aboutOf(kind.topic, idea), input.ask ?? ''].join(' '),
      await creatorPosts(ctx),
    );
    // Each network's post is written for it, all at once: its own length, tags and formats (Instagram never words
    // alone, Threads and X short) come from its rules in the writer's prompt and checkedPost.
    const tries = await Promise.allSettled(
      networks.map((network) =>
        writeOne(ctx, {
          business,
          network,
          playbook: here.playbook,
          idea: ideaForAi(idea),
          ask: input.ask ?? null,
          before: null,
          ...kind,
          recent: recentFor(seen),
          // What the person asked for says how to show it; otherwise it takes the next look (decision 39).
          look: input.ask
            ? null
            : planned && network === first
              ? planned.look
              : nextLook(seen, network, !!ctx.pictures),
          examples,
        }),
      ),
    );
    const done = networks.flatMap((network, i) => {
      const t = tries[i]!;
      if (t.status === 'rejected') {
        ctx.log.warn({ network, err: t.reason }, 'a post for one network wasn’t written');
        return [];
      }
      return t.value ? [{ network, post: t.value }] : [];
    });
    if (!done.length) {
      const failed = tries.find((t) => t.status === 'rejected');
      if (failed)
        throw failed.reason instanceof AiAskError ? aiRefusal(failed.reason) : failed.reason;
      throw emptyPost();
    }
    const slots = await openSlots(ctx, here);
    const kept: {
      postId: string;
      postAt: number | null;
      network: PostingNetwork;
      title: string;
      ownPhoto: boolean;
    }[] = [];
    for (const { network, post } of done) {
      const open = slots.filter((s) => s.network === network);
      const postAt = input.postAt ? new Date(input.postAt).getTime() : (open[0]?.at ?? null);
      // Written into one of the plan's open places (Write one), it's the AI's time; any other time is the person's.
      const placedBy = postAt === null || open.some((s) => s.at === postAt) ? 'ai' : 'person';
      const postId = await keep(ctx, post, {
        network,
        ideaId: idea?.id ?? null,
        postAt,
        askedBy: ctx.userId,
        placedBy,
        topic: kind.topic,
      });
      kept.push({
        postId,
        postAt,
        network,
        title: post.title,
        // A picture post the AI wants the person's own photo for waits for it (no picture is made).
        ownPhoto: hasPictures(post.format) && post.pictureWay === 'own',
      });
    }
    const at = kept[0]!.postAt;
    return {
      postId: kept[0]!.postId,
      postAt: at ? new Date(at).toISOString() : null,
      postIds: kept.map((k) => k.postId),
      // The networks whose post the AI didn't write this time.
      missed: networks.filter((n) => !done.some((d) => d.network === n)),
      // Each post written and where it went, so the phone can say so (the owner, 30 Nov).
      posts: kept.map((k) => ({
        postId: k.postId,
        network: k.network,
        title: k.title,
        postAt: k.postAt ? new Date(k.postAt).toISOString() : null,
        ownPhoto: k.ownPhoto,
      })),
    };
  },
};

/**
 * What AI on its own writes from (the owner, 14 Nov): one post planned the way Fill the calendar plans each, so it
 * takes the kind the weekly mix needs next and a waiting idea of that kind, or the next line from the lists, and the
 * next look (decisions 34 to 39).
 */
async function planOne(
  ctx: AddonScopeContext,
  network: PostingNetwork,
  seen: readonly PostSeen[],
): Promise<(PlannedWrite<{ network: PostingNetwork }> & { idea: IdeaRow | null }) | null> {
  const ideas = await ideasToUse(ctx);
  // Waiting ideas' topics count as taken, so a post written from the lists isn't about one of them.
  const reserved = (await ideasBefore(ctx)).map((i) => ({ angle: null, topic: i.topic }));
  const [p] = planWrites({
    slots: [{ network }],
    before: [...reserved, ...seen],
    ideas: ideas.map(ideaToPlan),
    lists: await listsHere(ctx),
    photos: !!ctx.pictures,
  });
  if (!p) return null;
  return { ...p, idea: p.ideaId ? (ideas.find((i) => i.id === p.ideaId) ?? null) : null };
}

const RewriteInput = z
  .object({ postId: z.uuid(), ask: z.string().trim().max(POST_LIMITS.ask).optional() })
  .strict();

export const rewritePostNow: AddonWorkerAction<z.output<typeof RewriteInput>> = {
  permission: 'socialcontent.use',
  ai: {
    tool: 'socialcontent_rewrite_own_post',
    description:
      'Have the AI write one of the business’s own posts again, differently, or with what to change (ask: “shorter”, “more about pricing”). It takes the post’s OK back, so it waits for an OK again. A posted post can’t be written again.',
    autonomy: 'auto',
    keywords: ['rewrite post', 'write it again', 'change the caption'],
  },
  input: RewriteInput,
  async run(ctx, input) {
    await requireLiveOffer(ctx);
    return { postId: await rewriteOne(ctx, input.postId, input.ask ?? null, ctx.userId) };
  },
};

/**
 * Writes one post again: the same kind about the same topic, in new words, or with what to change. It takes the OK
 * back. Refused for one that went up or is going up, or isn't there anymore.
 */
async function rewriteOne(
  ctx: AddonScopeContext,
  postId: string,
  ask: string | null,
  askedBy: string | null,
): Promise<string> {
  const [was] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{
      network: string;
      format: ContentFormat;
      words: string;
      idea_id: string | null;
      state: string;
      angle: string | null;
      topic_list: string | null;
      topic: string | null;
    }>(
      tx,
      sql`select c.network, c.format, c.words, c.idea_id, c.state, c.angle, c.topic_list, c.topic
            from addon_socialcontent.content c
            join app.custom_records r on r.id = c.record_id and r.archived_at is null
            where c.record_id = ${postId}::uuid and c.workspace_id = ${ctx.scope.workspaceId}`,
    ),
  );
  if (!was || !isPostingNetwork(was.network))
    throw HfosError.notFound(
      'That post isn’t there anymore. Refresh the page to see the ones there are.',
    );
  if (was.state === 'posted' || was.state === 'posting')
    throw HfosError.rule(
      'socialcontent_post_posted',
      409,
      'That post already went up, so it can’t be written again here.',
    );
  const here = await hereOf(ctx);
  const idea = was.idea_id ? await ideaOf(ctx, was.idea_id).catch(() => null) : null;
  // Written again, it stays the same kind about the same topic (decisions 34 and 36), in new words.
  const topic = topicOf(was.topic_list, was.topic);
  let post: WrittenPost | null;
  try {
    post = await writeOne(ctx, {
      network: was.network,
      playbook: here.playbook,
      idea: ideaForAi(idea),
      ask,
      before: { words: was.words, format: was.format },
      angle: isAngle(was.angle) ? was.angle : null,
      topic,
      recent: recentFor(await postsBefore(ctx)),
      examples: examplesFor(
        [aboutOf(topic, idea), ask ?? '', was.words.slice(0, 300)].join(' '),
        await creatorPosts(ctx),
      ),
    });
  } catch (e) {
    throw e instanceof AiAskError ? aiRefusal(e) : e;
  }
  if (!post) throw emptyPost();
  await keep(ctx, post, { network: was.network, postId, askedBy, topic });
  return postId;
}

/**
 * Redo on picked posts waiting to go up (the owner, 15 Nov): each is queued to be written again by the AI
 * (`socialcontent.rewrite`), `REWRITE_GAP_MS` apart, so a month of posts doesn't ask the AI all at once and the
 * person needn't keep the page open. Each takes its OK back once it's written. Posts that went up, or didn't post,
 * are redone by `socialcontent.content.redo` instead; hidden ones are left until they're shown again.
 */
export const rewriteManyNow: AddonWorkerAction<z.output<typeof ContentRewriteManyInput>> = {
  permission: 'socialcontent.use',
  ai: {
    tool: 'socialcontent_rewrite_own_posts',
    description:
      'Have the AI write several of the business’s own posts waiting to go up (drafts or OK’d ones, not hidden) again, in new words: the Calendar’s Redo on picked posts. They’re written in the background a few at a time, over a few minutes; each takes its OK back, so it waits for an OK again. Says which it couldn’t write again and why. Posts that went up or didn’t post are redone with socialcontent_redo_own_posts instead.',
    // It writes drafts again, as Write it again does, and reaches nobody.
    autonomy: 'auto',
    keywords: ['rewrite posts', 'redo posts', 'write these again'],
  },
  input: ContentRewriteManyInput,
  async run(ctx, input) {
    await requireLiveOffer(ctx);
    const ids = [...new Set(input.postIds)];
    const found = await asWorker(ctx.db, ctx.scope, (tx) =>
      rows<{ id: string; title: string; network: string; state: ContentState; hidden: boolean }>(
        tx,
        sql`select c.record_id as id, r.name as title, c.network, c.state, c.hidden_at is not null as hidden
            from addon_socialcontent.content c
            join app.custom_records r on r.id = c.record_id and r.archived_at is null
            where c.workspace_id = ${ctx.scope.workspaceId} and c.record_id = any(${`{${ids.join(',')}}`}::uuid[])`,
      ),
    );
    const byId = new Map(found.map((f) => [f.id, f]));
    const notAsked: { postId: string; title: string; why: string }[] = [];
    const go: string[] = [];
    for (const id of ids) {
      const c = byId.get(id);
      if (!c) notAsked.push({ postId: id, title: '', why: W.picking.rewriteWhy.gone });
      else if (canRewrite(c)) go.push(id);
      else
        notAsked.push({
          postId: id,
          title: c.title,
          why:
            c.hidden || c.state === 'skipped'
              ? W.picking.rewriteWhy.hidden
              : c.state === 'failed'
                ? W.picking.rewriteWhy.failed
                : c.state === 'posted' || c.state === 'posting'
                  ? W.picking.rewriteWhy.up
                  : W.picking.rewriteWhy.network,
        });
    }
    const now = Date.now();
    await asWorker(ctx.db, ctx.scope, async (tx) => {
      for (const [i, postId] of go.entries())
        await scheduleAddonJob(
          tx,
          { id: ctx.manifest.id, generation: ctx.generation },
          {
            kind: REWRITE_JOB,
            dedupeKey: `${REWRITE_JOB}:${postId}`,
            runAt: new Date(now + i * REWRITE_GAP_MS),
            payload: { postId, askedBy: ctx.userId },
            workspaceId: ctx.scope.workspaceId,
            organizationId: ctx.scope.organizationId,
          },
        );
    });
    return { asked: go.length, notAsked };
  },
};

/**
 * `socialcontent.rewrite`: one post Redo asked to be written again. One that went up, is hidden or is gone since is
 * left as it is; with the main offer no longer live it waits for nothing. What the AI couldn't write is logged, not
 * tried again: the person sees the old words still and can press Write it again.
 */
export const runRewrite: AddonJobHandler = async (ctx) => {
  const postId = String(ctx.job.payload['postId'] ?? '');
  const askedBy =
    typeof ctx.job.payload['askedBy'] === 'string' ? ctx.job.payload['askedBy'] : null;
  const [c] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ network: string; state: ContentState; hidden: boolean }>(
      tx,
      sql`select c.network, c.state, c.hidden_at is not null as hidden
          from addon_socialcontent.content c
          join app.custom_records r on r.id = c.record_id and r.archived_at is null
          where c.record_id = ${postId}::uuid and c.workspace_id = ${ctx.scope.workspaceId}`,
    ),
  );
  if (!c || !canRewrite(c)) return;
  if (!(await offerIsLive(ctx))) {
    ctx.log.info(
      { postId },
      'a post Redo asked for isn’t written again: the main offer isn’t live',
    );
    return;
  }
  try {
    await rewriteOne(ctx, postId, null, askedBy);
  } catch (e) {
    if (!(e instanceof HfosError)) throw e;
    ctx.log.warn({ err: e, postId }, 'a post Redo asked for couldn’t be written again');
  }
};

// ------------------------------------------------------------------------------------------------ the calendar

export async function queueFill(
  ctx: AddonScopeContext,
  at: Date,
  pullEarlier: boolean,
): Promise<void> {
  await asWorker(ctx.db, ctx.scope, (tx) =>
    scheduleAddonJob(
      tx,
      { id: ctx.manifest.id, generation: ctx.generation },
      {
        kind: CALENDAR_JOB,
        dedupeKey: `${CALENDAR_JOB}:${ctx.scope.workspaceId}`,
        runAt: at,
        payload: {},
        workspaceId: ctx.scope.workspaceId,
        organizationId: ctx.scope.organizationId,
      },
      { pullEarlier },
    ),
  );
}

export const fillCalendarNow: AddonWorkerAction<Record<string, never>> = {
  permission: 'socialcontent.use',
  ai: {
    tool: 'socialcontent_fill_calendar',
    description:
      'Fill the business’s content calendar: the AI writes a post for each open day in the plan over the next two weeks (saved ideas first, then new ones, then from the Playbook), each waiting for an OK, with their pictures. After that it tops up once a week on its own. Says how many open days there are; the posts show on the calendar as they’re written, over a few minutes. Refused until the business’s main offer is live.',
    autonomy: 'auto',
    keywords: ['fill calendar', 'content calendar', 'plan my posts', 'next two weeks of posts'],
  },
  input: z.object({}).strict() as unknown as z.ZodType<Record<string, never>>,
  async run(ctx) {
    const here = await hereOf(ctx);
    if (!here.autoFill)
      throw HfosError.rule(
        'socialcontent_fill_off',
        409,
        'Filling the calendar is off, so the AI doesn’t write posts on its own. Turn on Fill on its own on the Calendar page or in Settings → Posting, and it fills the open days right away.',
      );
    await requireLiveOffer(ctx);
    const open = await openSlots(ctx, here);
    // With every day taken, it still runs while the AI's drafts from before wait to be written again (decision 37).
    if (!open.length && !(await oldDrafts(ctx, 1)).length) return { open: 0 };
    await queueFill(ctx, new Date(), true);
    return { open: open.length };
  },
};

/** Ideas to write from, best first: saved ones, then new ones, oldest first. */
async function ideasToUse(ctx: AddonScopeContext): Promise<IdeaRow[]> {
  return asWorker(ctx.db, ctx.scope, (tx) =>
    rows<IdeaRow>(
      tx,
      sql`select ${IDEA_COLUMNS} from addon_socialcontent.ideas
          where workspace_id = ${ctx.scope.workspaceId} and state in ('saved', 'new')
          order by (state = 'saved') desc, coalesce(decided_at, created_at)
          limit 60`,
    ),
  );
}

const ideaToPlan = (i: IdeaRow): IdeaToPlan => ({
  id: i.id,
  network: i.network,
  angle: i.angle,
  topic: topicOf(i.topic_list, i.topic),
  saved: i.state === 'saved',
  fact: i.source_url !== null,
});

/**
 * Ideas get more on their own (decision 35): 10 when fewer than 5 wait and there's a Playbook to write them from. The
 * AI's limit or a busy model leaves the ones there are: the calendar writes from the lists meanwhile.
 */
async function topUpIdeas(ctx: AddonScopeContext, here: Here, business: string): Promise<void> {
  if (!here.playbook) return;
  const [w] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ n: number }>(
      tx,
      sql`select count(*)::int as n from addon_socialcontent.ideas
          where workspace_id = ${ctx.scope.workspaceId} and state in ('saved', 'new')`,
    ),
  );
  if ((w?.n ?? 0) >= VARIETY.ideasBelow) return;
  try {
    await suggestIdeas(ctx, business, VARIETY.ideasAdded);
  } catch (e) {
    if (!(e instanceof AiAskError)) throw e;
    ctx.log.info({ code: e.code }, 'more content ideas wait for the AI');
  }
}

/**
 * The first look for news and facts (decision 38), before the first posts with variety are written, so they can use
 * them; then it looks once a week. The AI's limit or a busy model leaves it to the weekly look.
 */
async function firstResearch(ctx: AddonScopeContext, business: string): Promise<void> {
  if (await everResearched(ctx)) return;
  await queueResearch(ctx, new Date(Date.now() + 7 * 86_400_000));
  try {
    const kept = await researchNow(ctx, business);
    ctx.log.info({ kept }, 'the first content research kept news and facts as ideas');
  } catch (e) {
    if (!(e instanceof AiAskError)) throw e;
    ctx.log.info({ code: e.code }, 'the first content research waits for the weekly look');
  }
}

/** Whether it still fills on its own: turned off, a fill under way stops before its next post. */
async function fillsOnItsOwn(ctx: AddonScopeContext): Promise<boolean> {
  const [s] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ auto_fill: boolean }>(
      tx,
      sql`select auto_fill from addon_socialcontent.settings where workspace_id = ${ctx.scope.workspaceId}`,
    ),
  );
  return s?.auto_fill ?? true;
}

/**
 * The AI's drafts from before the mix (decision 37): no kind, written by the calendar on its own, still drafts nobody
 * changed, ahead or with no day, and with no photo or video of the person's own added. Video drafts from before it
 * stopped writing videos (the owner, 11 Nov) are among them.
 */
async function oldDrafts(
  ctx: AddonScopeContext,
  most: number,
): Promise<{ record_id: string; network: string; post_at: Date | string | null }[]> {
  return asWorker(ctx.db, ctx.scope, (tx) =>
    // A raw read hands a time back as text, not a Date.
    rows<{ record_id: string; network: string; post_at: Date | string | null }>(
      tx,
      sql`select c.record_id, c.network, c.post_at from addon_socialcontent.content c
          join app.custom_records r on r.id = c.record_id and r.archived_at is null
          where c.workspace_id = ${ctx.scope.workspaceId} and c.made_by = 'ai' and c.state = 'draft'
            and c.angle is null and c.created_by is null
            and (c.post_at is null or c.post_at > now())
            and (c.picture_way <> 'own' or cardinality(c.file_ids) = 0)
            and not exists (select 1 from app.events e
              where e.workspace_id = c.workspace_id and e.entity_id = c.record_id
                and e.event_type = 'socialcontent.content.saved')
          order by c.post_at nulls last, c.created_at
          limit ${most}`,
    ),
  );
}

/** A place to write a post into: an open day on the calendar, or a draft from before on its day. */
type Slot = {
  readonly network: PostingNetwork;
  readonly at: number | null;
  readonly postId?: string;
};

/** Writes each of a plan's posts: kept on its own day, or over the draft it takes the place of. How many it wrote. */
async function writePlanned(
  ctx: AddonScopeContext,
  here: Here,
  business: string,
  plan: readonly PlannedWrite<Slot>[],
  ideas: readonly IdeaRow[],
  seen: PostSeen[],
  creators: readonly CreatorPost[],
  gate: { readonly fromLists: boolean } | null,
): Promise<number | null> {
  let written = 0;
  for (const p of plan) {
    if (!(await fillsOnItsOwn(ctx))) return null;
    const idea = p.ideaId ? (ideas.find((i) => i.id === p.ideaId) ?? null) : null;
    // With no Playbook or idea yet, it writes from the main offer and its lists only once they're all filled
    // (decision 32: setting up on its own writes 3 days on, Playbook or not).
    if (gate && !idea && !here.playbook && !gate.fromLists) break;
    const post = await writeOne(ctx, {
      business,
      network: p.slot.network,
      playbook: here.playbook,
      idea: ideaForAi(idea),
      ask: null,
      before: null,
      angle: p.angle,
      topic: p.topic,
      recent: recentFor(seen),
      examples: examplesFor(aboutOf(p.topic, idea), creators),
      look: p.look,
    });
    if (!post) continue;
    await keep(ctx, post, {
      network: p.slot.network,
      ...(p.slot.postId ? { postId: p.slot.postId } : { postAt: p.slot.at }),
      ideaId: idea?.id ?? null,
      topic: p.topic,
    });
    seen.unshift({
      title: post.title,
      hook: post.hook,
      angle: post.angle,
      topic: p.topic,
      fact: !!idea?.source_url,
      format: post.format,
      photo: post.pictureWay === 'photo',
      network: p.slot.network,
    });
    written++;
  }
  return written;
}

/**
 * `socialcontent.calendar`: a post for each open day in the plan over the next two weeks, a few at a time, each the
 * kind the weekly mix needs next about the next line from the lists, or a waiting idea of that kind (decisions 34 to
 * 36). First, the AI's drafts from before the mix are written again on their days (decision 37). Once every day has
 * one, it's marked filled and runs again in a week. Turned off (Fill on its own), it stops before its next post and
 * isn't queued again: turning it back on queues it (onSettingsSaved). With no main offer live, it writes nothing and
 * waits: putting the offer live queues it (onOfferPublished, pick 7b).
 */
export const runCalendar: AddonJobHandler = async (ctx) => {
  try {
    const here = await hereOf(ctx);
    if (!here.autoFill) {
      ctx.log.info('the content calendar fills on its own no more: it was turned off');
      return;
    }
    if (!(await offerIsLive(ctx))) {
      ctx.log.info('the content calendar waits for the main offer to go live');
      return;
    }
    const business = await businessText(ctx);
    const lists = await listsHere(ctx);
    await firstResearch(ctx, business);
    await topUpIdeas(ctx, here, business);
    const ideas = await ideasToUse(ctx);
    const seen = await postsBefore(ctx);
    const creators = await creatorPosts(ctx);
    // Waiting ideas' topics count as taken, so a post written from the lists isn't about one of them.
    const reserved = (await ideasBefore(ctx)).map((i) => ({ angle: null, topic: i.topic }));

    const old = await oldDrafts(ctx, VARIETY.rewritePerRun + 1);
    const redo = old.slice(0, VARIETY.rewritePerRun).flatMap((d) =>
      isPostingNetwork(d.network)
        ? [
            {
              network: d.network,
              at: d.post_at ? new Date(d.post_at).getTime() : null,
              postId: d.record_id,
            },
          ]
        : [],
    );
    let rewritten = 0;
    if (redo.length) {
      const planned = planWrites({
        slots: redo,
        before: [...reserved, ...seen],
        ideas: ideas.map(ideaToPlan),
        lists,
        photos: !!ctx.pictures,
      });
      const done = await writePlanned(ctx, here, business, planned, ideas, seen, creators, null);
      if (done === null) return;
      rewritten = done;
      ctx.log.info({ rewritten }, 'the AI’s drafts from before were written again with variety');
      if (old.length > VARIETY.rewritePerRun) return { rescheduleAt: new Date(ctx.now + SOON_MS) };
    }

    const open = await openSlots(ctx, here);
    if (!open.length) {
      await executeCommand(
        ctx.db,
        calendarFilled,
        { workspaceId: ctx.scope.workspaceId, written: 0 },
        ctx.actor,
        ctx.meta,
      );
      return { rescheduleAt: new Date(ctx.now + WEEK_MS) };
    }
    const fromLists = !here.playbook && (await listsAllFilled(ctx));
    const room = Math.max(0, FILL_PER_RUN - rewritten);
    // The ideas left: one used just now was marked used.
    const left = await ideasToUse(ctx);
    const planned = planWrites({
      slots: open.slice(0, room).map((o) => ({ network: o.network, at: o.at })),
      before: [...reserved, ...seen],
      ideas: left.map(ideaToPlan),
      lists,
      photos: !!ctx.pictures,
    });
    const written = await writePlanned(ctx, here, business, planned, left, seen, creators, {
      fromLists,
    });
    if (written === null) return;
    if ((written || rewritten) && open.length > room)
      return { rescheduleAt: new Date(ctx.now + SOON_MS) };
    await executeCommand(
      ctx.db,
      calendarFilled,
      { workspaceId: ctx.scope.workspaceId, written },
      ctx.actor,
      ctx.meta,
    );
    return { rescheduleAt: new Date(ctx.now + WEEK_MS) };
  } catch (e) {
    if (!(e instanceof AiAskError)) throw e;
    if (e.retryable && ctx.attempt < 3) throw e;
    ctx.log.info({ code: e.code }, 'the content calendar waits for the AI');
    return { rescheduleAt: new Date(ctx.now + (e.retryable ? SOON_MS * 10 : LATER_MS)) };
  }
};

// ------------------------------------------------------------------------------------------------ the hours

/**
 * Queues `socialcontent.times` a little later, once for a business however much asks: the creators' posts saved, its
 * own posts' numbers read, or the plan changed (now).
 */
export async function queueTimes(ctx: AddonScopeContext, inMs: number): Promise<void> {
  await asWorker(ctx.db, ctx.scope, (tx) =>
    scheduleAddonJob(
      tx,
      { id: ctx.manifest.id, generation: ctx.generation },
      {
        kind: TIMES_JOB,
        dedupeKey: `${TIMES_JOB}:${ctx.scope.workspaceId}`,
        runAt: new Date(Date.now() + inMs),
        payload: {},
        workspaceId: ctx.scope.workspaceId,
        organizationId: ctx.scope.organizationId,
      },
      { pullEarlier: true },
    ),
  );
}

/**
 * `socialcontent.times` (decision 27): what AI picks learned about the hours, from the creators' posts and then the
 * business's own, and every post it placed that hasn't gone up, OK'd ones too, moved to the hour it now has for that
 * day. Posts a person set the time of, ones going up within half an hour, and I pick's networks stay as they are.
 */
export const runTimes: AddonJobHandler = async (ctx) => {
  const here = await hereOf(ctx);
  const now = Date.now();
  const moves = await asWorker(ctx.db, ctx.scope, async (tx) =>
    movesFor({
      plan: here.plan,
      times: await learnedTimesOf(tx, ctx.scope.workspaceId, here.timeZone),
      posts: await postsOnCalendar(tx, ctx.scope.workspaceId, here.timeZone, now),
      timeZone: here.timeZone,
      now,
    }),
  );
  if (!moves.length) return;
  const { output } = await executeCommand(
    ctx.db,
    contentRetime,
    {
      workspaceId: ctx.scope.workspaceId,
      moves: moves.slice(0, 500).map((m) => ({
        postId: m.id,
        from: new Date(m.from).toISOString(),
        to: new Date(m.to).toISOString(),
      })),
    },
    ctx.actor,
    ctx.meta,
  );
  ctx.log.info({ moved: output.moved }, 'AI picks moved posts to the hours it learned');
};

// ------------------------------------------------------------------------------------------------ pictures

const PictureInput = z
  .object({
    postId: z.uuid(),
    way: z.enum(['design', 'photo']).optional(),
    ask: z.string().trim().max(POST_LIMITS.ask).optional(),
  })
  .strict();

export const makePictureNow: AddonWorkerAction<z.output<typeof PictureInput>> = {
  permission: 'socialcontent.use',
  ai: {
    tool: 'socialcontent_make_post_picture',
    description:
      'Make the pictures for one of the business’s own posts again, or another way: "design" for a picture with words on it in the business’s colour (and each slide of a carousel), "photo" for a lifelike photo from OpenAI’s image AI with the words laid over it, under a carousel’s first slide (9¢ each). ask says what to change. They replace the AI’s earlier pictures and take the post’s OK back; they show on the post in a minute.',
    autonomy: 'auto',
    keywords: ['make picture', 'new image', 'design', 'photo for post'],
  },
  input: PictureInput,
  async run(ctx, input) {
    const [was] = await asWorker(ctx.db, ctx.scope, (tx) =>
      rows<{ format: ContentFormat; picture_way: string; state: string; design: unknown }>(
        tx,
        sql`select c.format, c.picture_way, c.state, c.design from addon_socialcontent.content c
            join app.custom_records r on r.id = c.record_id and r.archived_at is null
            where c.record_id = ${input.postId}::uuid and c.workspace_id = ${ctx.scope.workspaceId}`,
      ),
    );
    if (!was)
      throw HfosError.notFound(
        'That post isn’t there anymore. Refresh the page to see the ones there are.',
      );
    if (!hasPictures(was.format))
      throw HfosError.rule(
        'socialcontent_no_pictures',
        409,
        was.format === 'video'
          ? 'A video post has no pictures to make: record the video from its script.'
          : 'A post with words only has no picture. Change its format to Picture first.',
      );
    // Words over the person's own photo are designed again over the same photo (design tools, part 6).
    const own = !input.way && was.picture_way === 'own' ? ownPhotoOf(was.design) : null;
    if (own) {
      await executeCommand(
        ctx.db,
        contentPictured,
        { workspaceId: ctx.scope.workspaceId, postId: input.postId, state: 'waiting' },
        ctx.actor,
        ctx.meta,
      );
      await queuePictures(ctx, input.postId, {
        way: 'design',
        prompt: null,
        ask: input.ask ?? null,
        own,
      });
      return { postId: input.postId, way: 'design' as const };
    }
    const way = input.way ?? (was.picture_way === 'photo' ? 'photo' : 'design');
    if (way === 'photo' && !ctx.pictures)
      throw HfosError.rule(
        'socialcontent_photos_off',
        503,
        'Photo-style pictures aren’t set up on HandsFreeOS yet. Have it designed instead, or add your own photo.',
      );
    await executeCommand(
      ctx.db,
      contentPictured,
      { workspaceId: ctx.scope.workspaceId, postId: input.postId, state: 'waiting', way },
      ctx.actor,
      ctx.meta,
    );
    await queuePictures(ctx, input.postId, { way, prompt: null, ask: input.ask ?? null });
    return { postId: input.postId, way };
  },
};

export const REDRAW_ACTION = 'socialcontent.content.redraw';
export const OWN_PHOTO_ACTION = 'socialcontent.content.own_photo';

/** A post's pictures as kept, to change their words or put words on the person's own photo (design tools, part 6). */
async function picturesKept(ctx: AddonScopeContext, postId: string) {
  const [c] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{
      title: string;
      network: string;
      format: ContentFormat;
      state: string;
      picture_way: string;
      picture_state: string;
      design: Record<string, unknown> | null;
      file_ids: string[];
    }>(
      tx,
      sql`select r.name as title, c.network, c.format, c.state, c.picture_way, c.picture_state, c.design, c.file_ids
          from addon_socialcontent.content c
          join app.custom_records r on r.id = c.record_id and r.archived_at is null
          where c.record_id = ${postId}::uuid and c.workspace_id = ${ctx.scope.workspaceId}`,
    ),
  );
  if (!c)
    throw HfosError.notFound(
      'That post isn’t there anymore. Refresh the page to see the ones there are.',
    );
  if (c.state === 'posted' || c.state === 'posting')
    throw HfosError.rule(
      'socialcontent_post_went_up',
      409,
      c.state === 'posted'
        ? 'This post has gone up, so its pictures stay as they are. Write a new post to change them.'
        : 'This post is going up right now, so its pictures can’t change. Wait until it’s up.',
    );
  return c;
}

/**
 * Fix a word by hand (the owner's idea 15; design tools, part 6): the words on a post's drawn pictures changed and the
 * pictures drawn again from the same design, at no AI cost and with no check, so nothing is designed or made again.
 * Like any new pictures, they take the post's OK back.
 */
export const redrawPicturesNow: AddonWorkerAction<z.output<typeof ContentRedrawInput>> = {
  permission: 'socialcontent.use',
  ai: {
    tool: 'socialcontent_fix_picture_words',
    description:
      'Change the words on one of the business’s own posts’ pictures by hand and draw them again, keeping their design, colours and photo, at no AI cost: give `pages`, one for each picture in order (as the post’s pictureWords show them), each with `heading` and, where its layout draws them, `kicker` (the small line above), `body`, `items` (a list’s items or a before and after’s two sides), `mark` (a number page’s big number or a highlight’s painted words) and `footer`. Blank parts are left off. It can’t change words OpenAI made as part of a whole graphic: make those pictures again instead. The new pictures take the post’s OK back.',
    autonomy: 'auto',
    keywords: [
      'fix picture words',
      'typo on picture',
      'change words on image',
      'edit picture text',
    ],
  },
  input: ContentRedrawInput,
  async run(ctx, input) {
    const c = await picturesKept(ctx, input.postId);
    if (c.picture_state !== 'made')
      throw HfosError.rule(
        'socialcontent_pictures_not_ready',
        409,
        c.picture_state === 'failed'
          ? 'This post’s pictures didn’t get made, so there are no words on them to change. Press Make it again first.'
          : 'This post’s pictures are still being made. Try again in a minute, once they show.',
      );
    if (c.picture_way === 'own' && !ownPhotoOf(c.design))
      throw HfosError.rule(
        'socialcontent_own_photo_plain',
        409,
        'This picture is your own photo, with no words drawn on it. Press Put words on it to have words designed over it.',
      );
    const words = pictureWordsOf(c.design);
    if (!words)
      throw HfosError.rule(
        'socialcontent_words_not_drawn',
        409,
        (c.design?.['graphic'] as { passed?: unknown } | undefined)?.passed === true
          ? 'OpenAI made this picture words and all, so its words can’t be changed by hand. Press Make it again and say what to change.'
          : 'This picture was made before its photo was kept, so its words can’t be changed by hand. Press Make it again and say the words you want in What to change.',
      );
    if (input.pages.length !== words.length)
      throw HfosError.validation(
        [{ path: 'pages', message: `Send words for each of its ${words.length} pictures.` }],
        `This post has ${words.length === 1 ? '1 picture' : `${words.length} pictures`}: send words for each, in order.`,
      );
    const stored = designOf(c.design);
    if (!stored)
      throw HfosError.rule(
        'socialcontent_words_not_drawn',
        409,
        'This picture’s design wasn’t kept, so its words can’t be changed by hand. Press Make it again.',
      );
    const design: Design = {
      ...stored,
      pages: stored.pages.map((page, i) => {
        const w = input.pages[i]!;
        return {
          ...page,
          kicker: w.kicker,
          heading: w.heading,
          body: w.body,
          items: w.items.slice(0, 5),
          mark: w.mark,
          footer: w.footer,
        };
      }),
    };
    const photoId = design.photo ? photoFileOf(c.design) : null;
    let photo: Buffer | null = null;
    if (photoId) {
      const f = await readFileBytes(ctx, ctx.scope, photoId, KEPT_PICTURE_MOST);
      if (!f.ok)
        throw HfosError.rule(
          'socialcontent_photo_gone',
          409,
          'The photo under these words isn’t on the post anymore, so they can’t be drawn again. Press Make it again.',
        );
      photo = f.bytes;
    }
    const here = await hereOf(ctx);
    const shape = pictureShapeOf(c.network);
    const logo = await logoFor(ctx, here, design.pages.length);
    const pictures = await drawDesign(design, photo, shape, logo);
    const fileIds = await keepPictures(ctx, input.postId, c, pictures);
    // Only what drawing knows for free: words that didn't fit. The check before was of the old words.
    const cut = withCutWords(
      null,
      pictures.map((x) => !!x.cut),
    );
    const { check: _old, ...rest } = c.design ?? {};
    await executeCommand(
      ctx.db,
      contentPictured,
      {
        workspaceId: ctx.scope.workspaceId,
        postId: input.postId,
        state: 'made',
        fileIds,
        design: {
          ...rest,
          pages: design.pages,
          ...(cut ? { check: cut } : {}),
          logoOn: logo?.pages ?? [],
          edited: true,
        } as unknown as Record<string, unknown>,
      },
      ctx.actor,
      ctx.meta,
    );
    return { postId: input.postId, pictures: fileIds.length, cut: !!cut };
  },
};

const OwnPhotoInput = z
  .object({
    postId: z.uuid(),
    /** True puts words over the photo; false posts the photo plain again. */
    words: z.boolean(),
    ask: z.string().trim().max(POST_LIMITS.ask).optional(),
  })
  .strict();

/**
 * Words designed over the person's own photo (the owner's idea 14; design tools, part 6), or the photo posted plain
 * again. The design AI lays out the words (its colours, the business's fonts and layouts, the logo) over the photo,
 * which stays theirs: never sent to OpenAI, never made again, and the check never fails it for what's in it.
 */
export const ownPhotoWordsNow: AddonWorkerAction<z.output<typeof OwnPhotoInput>> = {
  permission: 'socialcontent.use',
  ai: {
    tool: 'socialcontent_words_on_own_photo',
    description:
      'For one of the business’s own posts with the person’s own photo: `words` true has the AI design words over the photo (from the post’s hook and words; ask says what to change), in the business’s colours, fonts and layouts with its logo, ready in a minute; `words` false puts the photo back as it was, with no words. Words go over one photo only, so a post with several photos is refused. The photo is never sent to OpenAI or changed. Either takes the post’s OK back.',
    autonomy: 'auto',
    keywords: ['words on my photo', 'text over photo', 'design my photo', 'plain photo'],
  },
  input: OwnPhotoInput,
  async run(ctx, input) {
    const c = await picturesKept(ctx, input.postId);
    if (c.picture_way !== 'own')
      throw HfosError.rule(
        'socialcontent_not_own_photo',
        409,
        'This post’s picture is made by HandsFreeOS, not your own photo. Add your photo to the post first, then put words on it.',
      );
    const own = ownPhotoOf(c.design);
    if (!input.words) {
      if (!own)
        throw HfosError.rule(
          'socialcontent_own_photo_plain',
          409,
          'This post already has your photo as it is, with no words on it.',
        );
      await executeCommand(
        ctx.db,
        contentPictured,
        {
          workspaceId: ctx.scope.workspaceId,
          postId: input.postId,
          state: 'made',
          fileIds: [own],
          design: null,
        },
        ctx.actor,
        ctx.meta,
      );
      return { postId: input.postId, words: false };
    }
    const photo = own ?? (c.file_ids.length === 1 ? c.file_ids[0]! : null);
    if (c.format !== 'photo' || !photo)
      throw HfosError.rule(
        'socialcontent_own_photo_one',
        409,
        c.file_ids.length
          ? `Words go over one photo, and this post has ${c.file_ids.length}. Keep one photo to put words on it, or post them as they are.`
          : 'This post has no photo yet. Add your photo first, then put words on it.',
      );
    await executeCommand(
      ctx.db,
      contentPictured,
      { workspaceId: ctx.scope.workspaceId, postId: input.postId, state: 'waiting' },
      ctx.actor,
      ctx.meta,
    );
    await queuePictures(ctx, input.postId, {
      way: 'design',
      prompt: null,
      ask: input.ask ?? null,
      own: photo,
    });
    return { postId: input.postId, words: true };
  },
};

export const FROM_PICTURES_ACTION = 'socialcontent.content.from_pictures';

const FromPicturesInput = z
  .object({
    postId: z.uuid(),
    /** The picture's id in Your pictures. */
    pictureId: z.uuid(),
    /** True puts it in place of the post's pictures (they stay among its files); else it goes after them. */
    instead: z.boolean().optional(),
  })
  .strict();

/**
 * One of Your pictures on a post, as its From Your pictures does on the web: a copy kept among the post's files, like a
 * photo the person added, so the post keeps it when the picture leaves the library. It's the person's own picture, so
 * it's never sent to OpenAI or changed. Like any new pictures, it takes the post's OK back.
 */
export const fromPicturesNow: AddonWorkerAction<z.output<typeof FromPicturesInput>> = {
  permission: 'socialcontent.use',
  ai: {
    tool: 'socialcontent_add_your_picture',
    description:
      'Put one of the business’s own pictures (Your pictures: its pictureId from read_picture_list) on one of its own posts, as From Your pictures on the post does: a copy is kept among the post’s files and goes after its pictures, or in their place with `instead` (the earlier ones stay among its files). The post then uses the person’s own picture, which is never sent to OpenAI or changed, and an OK’d post waits for an OK again. A post with words only or a video has no pictures, and one that has gone up keeps its own.',
    autonomy: 'auto',
    keywords: ['your pictures', 'my picture on a post', 'use my photo', 'picture from library'],
  },
  input: FromPicturesInput,
  async run(ctx, input) {
    const c = await picturesKept(ctx, input.postId);
    if (!hasPictures(c.format))
      throw HfosError.rule(
        'socialcontent_no_pictures',
        409,
        c.format === 'video'
          ? 'A video post takes a video, not a picture. Change its format to Picture first, or add your video.'
          : 'A post with words only has no picture. Change its format to Picture first.',
      );
    if (c.picture_state === 'waiting' || c.picture_state === 'making')
      throw HfosError.rule(
        'socialcontent_pictures_making',
        409,
        'Its pictures are being made right now. Wait a minute until they’re done, then add yours.',
      );
    const [picture] = await asWorker(ctx.db, ctx.scope, (tx) =>
      rows<{ name: string; status: string; path: string | null }>(
        tx,
        sql`select name, status, path from app.design_pictures
            where id = ${input.pictureId}::uuid and workspace_id = ${ctx.scope.workspaceId}
              and removed_at is null`,
      ),
    );
    if (!picture)
      throw HfosError.notFound(
        'That picture isn’t in Your pictures anymore. Pick one that’s there, or upload it again in Settings → Workspace → Your pictures.',
      );
    if (picture.status !== 'ready' || !picture.path)
      throw HfosError.rule(
        'socialcontent_picture_not_ready',
        409,
        picture.status === 'failed'
          ? `“${picture.name}” couldn’t be used in Your pictures, so it can’t go on a post. Pick another picture.`
          : `“${picture.name}” is still being made ready in Your pictures. Try again in a minute.`,
      );
    const kept = input.instead ? [] : c.file_ids;
    if (kept.length >= CALENDAR.picturesMost)
      throw HfosError.rule(
        'socialcontent_pictures_full',
        409,
        `This post has ${kept.length} pictures, the most a post takes. Remove one first, or put this one in their place.`,
      );
    const ws = ctx.scope.workspaceId;
    const { fileId, name } = await copyFromPictures(ctx, input.postId, {
      name: picture.name,
      path: picture.path,
    });
    await executeCommand(
      ctx.db,
      contentPictured,
      {
        workspaceId: ws,
        postId: input.postId,
        state: 'made',
        way: 'own',
        fileIds: [...kept, fileId],
        // Words designed over their photo go with the pictures they were drawn on, as when a person adds one.
        ...(ownPhotoOf(c.design) ? { design: null } : {}),
      },
      ctx.actor,
      ctx.meta,
    );
    return { postId: input.postId, fileId, pictures: kept.length + 1, name };
  },
};

/**
 * A copy of one of Your pictures kept among a post's files, as From Your pictures does: the file's id and name. The
 * post keeps it when the picture leaves the library.
 */
export async function copyFromPictures(
  ctx: AddonScopeContext,
  postId: string,
  picture: { readonly name: string; readonly path: string },
  fileId: string = randomUUID(),
): Promise<{ fileId: string; name: string }> {
  const ws = ctx.scope.workspaceId;
  if (!picture.path.startsWith(`${ws}/`)) throw HfosError.notFound();
  const bytes = await ctx.store.download(PICTURE_BUCKET, picture.path);
  const name = `${picture.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 190) || 'picture'}.webp`;
  const path = storedFilePath(ws, 'custom_record', postId, fileId, name);
  assertInWorkspace(path, ws);
  await ctx.store.upload('attachments', path, bytes, 'image/webp', { upsert: true });
  await executeCommand(
    ctx.db,
    fileStore,
    {
      workspaceId: ws,
      id: fileId,
      recordType: 'custom_record',
      recordId: postId,
      name,
      mimeType: 'image/webp',
      from: 'your_pictures',
    },
    ctx.actor,
    ctx.meta,
  );
  return { fileId, name };
}

type PostForPictures = {
  title: string;
  network: string;
  format: ContentFormat;
  hook: string | null;
  words: string;
  slides: unknown;
  picture: string | null;
  state: string;
  /** Where its link goes, or null when it carries none: its pictures never point to one that isn't there. */
  link_place: string | null;
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'post';

/** Keeps a picture it made as a file on the post. */
async function keepPicture(
  ctx: AddonScopeContext,
  postId: string,
  bytes: Buffer,
  name: string,
  mimeType: 'image/png' | 'image/jpeg',
): Promise<string> {
  const ws = ctx.scope.workspaceId;
  const fileId = randomUUID();
  const path = storedFilePath(ws, 'custom_record', postId, fileId, name);
  assertInWorkspace(path, ws);
  await ctx.store.upload('attachments', path, bytes, mimeType, { upsert: true });
  await executeCommand(
    ctx.db,
    fileStore,
    {
      workspaceId: ws,
      id: fileId,
      recordType: 'custom_record',
      recordId: postId,
      name,
      mimeType,
      from: 'ai',
    },
    ctx.actor,
    ctx.meta,
  );
  return fileId;
}

/** A photo or graphic OpenAI made for a post, cut to its network's shape: Instagram's own (3:4), else 4:5. */
interface MadePhoto {
  readonly bytes: Buffer;
  /** What it shows, for the design AI. */
  readonly shows: string;
  /** What OpenAI was asked it shows, to ask again when the check finds a mistake in it. */
  readonly scene: string;
}

/** The business's last designs, most recent first: the next one starts with a different layout (decision 39). */
async function designsBefore(ctx: AddonScopeContext, postId: string) {
  return asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ style: string | null; font: string | null }>(
      tx,
      sql`select c.design ->> 'style' as style, c.design ->> 'font' as font
          from addon_socialcontent.content c
          where c.workspace_id = ${ctx.scope.workspaceId} and c.design is not null
            and c.record_id <> ${postId}::uuid
          order by c.updated_at desc limit 3`,
    ),
  );
}

/** How the business's last photo posts' pictures went, most recent first: whether OpenAI's graphic was tried and passed. */
async function graphicsBefore(
  ctx: AddonScopeContext,
  postId: string,
): Promise<(GraphicTry | null)[]> {
  const found = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ graphic: { tried?: unknown; passed?: unknown } | null }>(
      tx,
      sql`select c.design -> 'graphic' as graphic from addon_socialcontent.content c
          where c.workspace_id = ${ctx.scope.workspaceId} and c.picture_way = 'photo'
            and c.picture_state = 'made' and c.record_id <> ${postId}::uuid
          order by c.updated_at desc limit 10`,
    ),
  );
  return found.map((r) =>
    r.graphic ? { tried: r.graphic.tried === true, passed: r.graphic.passed === true } : null,
  );
}

const slidesOf = (p: PostForPictures) =>
  Array.isArray(p.slides)
    ? (p.slides as { heading?: unknown; body?: unknown }[]).map((s) => ({
        heading: String(s.heading ?? ''),
        body: String(s.body ?? ''),
      }))
    : [];

/** The design AI lays out a post's pages; `photo` is what the photo under the first page shows, when it has one. */
async function askDesign(
  ctx: AddonScopeContext,
  here: Here,
  business: string,
  postId: string,
  p: PostForPictures,
  ask: string | null,
  photo: string | null,
): Promise<Design> {
  const slides = slidesOf(p);
  const pagesWanted = p.format === 'carousel' && slides.length ? slides.length : 1;
  const allowed = designAllowedOf(here.look, here.kitFont);
  const choices = designChoices(await designsBefore(ctx, postId), !!photo, Math.random, allowed);
  const { value } = await askStructured(ctx, ctx.scope, {
    system: designSystemFor(allowed),
    messages: [
      {
        role: 'user',
        content: designPrompt({
          business,
          businessName: here.businessName,
          color: here.color,
          post: {
            network: isPostingNetwork(p.network) ? p.network : 'instagram',
            format: p.format,
            hook: p.hook,
            words: p.words,
            slides,
            picture: p.picture,
          },
          ask,
          photo,
          choices,
          link: isLinkPlace(p.link_place) ? p.link_place : null,
          layouts: allowed.layouts,
        }),
      },
    ],
    schema: designSchemaFor(allowed),
    zod: DesignAnswer,
    maxTokens: 3000,
    usage: { source: 'addon', addonId: ctx.manifest.id },
  });
  const design = checkedDesign(value, here.color, pagesWanted, {
    photo: !!photo,
    avoid: choices.avoid,
    noLink: !isLinkPlace(p.link_place),
    allowed,
  });
  if (!design) throw new PictureError('The AI’s design had no words to put on the picture.', true);
  return design;
}

/** A picture as the check is shown it: one with a photo in it (a JPEG, `Drawn`) is looked at whole. */
interface ToCheck {
  readonly bytes: Buffer;
  readonly photo: boolean;
}

/**
 * Claude looks at the pictures beside the words they should say (decision 40). Null when it couldn't be asked: the
 * check never stops a drawn picture, but an OpenAI graphic is kept only when it passed.
 */
async function checkPictures(
  ctx: AddonScopeContext,
  pictures: readonly ToCheck[],
  pages: readonly PageToCheck[],
): Promise<PictureCheck | null> {
  try {
    const images: AiContent[] = [];
    for (const { bytes, photo } of pictures)
      images.push({
        type: 'image',
        mediaType: 'image/jpeg',
        data: (
          await sharp(bytes)
            // Whole, in its own shape: Instagram's isn't cut to 4:5 for the check. A page with a photo at full size,
            // so a thing bent out of shape shows (the owner, 17 Nov); the others smaller, enough to read every word.
            .resize(
              photo ? CHECKS.photoWidth : CHECKS.width,
              photo ? CHECKS.photoHeight : CHECKS.height,
              { fit: 'inside', withoutEnlargement: true },
            )
            .jpeg({ quality: photo ? 90 : 82 })
            .toBuffer()
        ).toString('base64'),
      });
    const { value } = await askStructured(ctx, ctx.scope, {
      system: PICTURE_CHECK_SYSTEM,
      messages: [
        { role: 'user', content: [...images, { type: 'text', text: pictureCheckPrompt(pages) }] },
      ],
      schema: PICTURE_CHECK_SCHEMA,
      zod: PictureCheckAnswer,
      // Room for what it went over in each photo too (photoLooked).
      maxTokens: 2500,
      usage: { source: 'addon', addonId: ctx.manifest.id },
    });
    return checkedPictureCheck(value, pictures.length);
  } catch (e) {
    if (!(e instanceof AiAskError)) throw e;
    ctx.log.warn({ code: e.code }, 'the pictures couldn’t be checked');
    return null;
  }
}

/**
 * The brand kit's logo for a post's pictures (design tools, part 6), with the pages that carry it: none when the business
 * picked Never or the kit has no logo. A logo that can't be read leaves the pictures without it rather than failing them.
 */
async function logoFor(ctx: AddonScopeContext, here: Here, pages: number): Promise<LogoOn | null> {
  if (!here.logoPath || here.look.logo === 'never' || pages < 1) return null;
  try {
    const bytes = await ctx.store.download(LOOK_BUCKET, here.logoPath);
    return {
      bytes,
      pages: Array.from({ length: pages }, (_, i) => logoOnPage(here.look.logo, i, pages)),
    };
  } catch (e) {
    ctx.log.warn({ err: e }, 'the brand kit’s logo couldn’t be read; the pictures go without it');
    return null;
  }
}

/** Which pages carry the logo, kept on the design so a later check is told it's there on purpose. */
const logoKept = (logo: LogoOn | null): { logoOn?: boolean[] } =>
  logo?.pages.some(Boolean) ? { logoOn: [...logo.pages] } : {};

/** The pages as the check is told them, with the logo and the business's own photo said to be on purpose. */
const pagesToCheck = (d: Design, logo: LogoOn | null, ownPhoto: boolean): PageToCheck[] =>
  d.pages.map((page, i) =>
    pageToCheck(page, { logo: !!logo?.pages[i], ownPhoto: ownPhoto && i === 0 }),
  );

/**
 * Draws a design and has it checked (decision 40); one that fails is tried up to twice more (`CHECKS.retries`), and
 * the one with the fewest problems is kept. A problem in the words or the layout is designed again with the problems
 * to fix; a mistake in the photo itself, like a blank screen in someone's hand or words showing through from it (the
 * owner, 15 and 16 Nov), has the photo made again, at its 9¢, told what to avoid. When the photo can't be made again,
 * the one before stays.
 */
async function drawChecked(
  ctx: AddonScopeContext,
  here: Here,
  business: string,
  postId: string,
  p: PostForPictures,
  ask: string | null,
  first: Design,
  photo: MadePhoto | null,
  own = false,
): Promise<{
  design: Design;
  pictures: Drawn[];
  check: PictureCheck | null;
  photo: MadePhoto | null;
  logo: LogoOn | null;
}> {
  const shape = pictureShapeOf(p.network);
  const logos = new Map<number, LogoOn | null>();
  const logoOf = async (pages: number) => {
    if (!logos.has(pages)) logos.set(pages, await logoFor(ctx, here, pages));
    return logos.get(pages)!;
  };
  const drawn = async (d: Design, under: MadePhoto | null) => {
    const logo = await logoOf(d.pages.length);
    const pictures = await drawDesign(d, under?.bytes ?? null, shape, logo);
    const checked = withCutWords(
      await checkPictures(
        ctx,
        pictures.map((x) => ({ bytes: x.bytes, photo: x.mimeType === 'image/jpeg' })),
        pagesToCheck(d, logo, own && !!under),
      ),
      pictures.map((x) => !!x.cut),
    );
    // The business's own photo was taken with a camera: what the check finds in it isn't the image AI's to fix.
    const check = own ? withoutPhotoProblems(checked) : checked;
    return { design: d, pictures, check, photo: under, logo };
  };
  let last = await drawn(first, photo);
  let best = last;
  let under = photo;
  for (let tried = 0; tried < CHECKS.retries && last.check && !last.check.passes; tried++) {
    const failed: PictureCheck = last.check;
    const photoWrong = under !== null && !!failed.photo?.length;
    ctx.log.info(
      { postId, problems: failed.problems, photo: photoWrong, tried: tried + 1 },
      photoWrong
        ? 'a picture’s photo failed its check; making the photo again'
        : 'a design failed its check; designing it again',
    );
    try {
      let again = under;
      if (photoWrong && under)
        try {
          again = {
            ...under,
            bytes: await openAiPicture(
              ctx,
              postId,
              p.title,
              photoPromptFor(under.scene, photoFixAsk(failed.photo ?? [], ask), shape),
              'Photo-style picture, made again after its check',
              shape,
            ),
          };
        } catch (e) {
          if (!(e instanceof PictureError)) throw e;
          ctx.log.warn(
            { err: e, postId },
            'the photo couldn’t be made again; the one before stays',
          );
        }
      // Only a photo's mistakes: the same design goes over the new photo.
      const design =
        photoWrong && !designProblems(failed).length
          ? last.design
          : await askDesign(
              ctx,
              here,
              business,
              postId,
              p,
              // Without a photo, every problem is the design's to fix.
              fixAsk(under ? failed : { passes: false, problems: failed.problems }, ask),
              again?.shows ?? null,
            );
      if (design === last.design && again === under) break;
      last = await drawn(design, again);
      under = again;
      if (!last.check || !best.check || last.check.problems.length <= best.check.problems.length)
        best = last;
    } catch (e) {
      if (!(e instanceof AiAskError) && !(e instanceof PictureError)) throw e;
      break;
    }
  }
  return best;
}

async function keepPictures(
  ctx: AddonScopeContext,
  postId: string,
  p: Pick<PostForPictures, 'title'>,
  pictures: readonly Drawn[],
): Promise<string[]> {
  const fileIds: string[] = [];
  for (const [i, pic] of pictures.entries())
    fileIds.push(
      await keepPicture(
        ctx,
        postId,
        pic.bytes,
        `${slug(p.title)}${pictures.length > 1 ? `-${i + 1}` : ''}.${pic.mimeType === 'image/jpeg' ? 'jpg' : 'png'}`,
        pic.mimeType,
      ),
    );
  return fileIds;
}

/**
 * OpenAI makes one picture for a post (decisions 14, 39 and 40): a photo with no words, or a whole graphic with the
 * words in it. Each is charged its 9¢ as soon as it's made, kept or not, since OpenAI charges for it.
 */
async function openAiPicture(
  ctx: AddonScopeContext,
  postId: string,
  title: string,
  prompt: string,
  what: string,
  shape: PictureShape,
): Promise<Buffer> {
  const maker = ctx.pictures;
  if (!maker)
    throw new PictureError(
      'Photo-style pictures aren’t set up on HandsFreeOS yet. Have it designed instead, or add your own photo.',
      false,
    );
  const room = await asWorker(ctx.db, ctx.scope, (tx) =>
    walletRoom(tx, ctx.scope.workspaceId, 'ai', (m, e) => ctx.log.error({ err: e }, m)),
  );
  if (!room.allowed) throw new PictureError(walletRefusal(room, 'ai').message, false);
  const made = await maker.make(prompt, { square: shape === '1:1' });
  if (made.model !== maker.model)
    ctx.log.warn(
      { postId, model: maker.model, backup: made.model },
      'the image model was busy; the backup made the picture',
    );
  await chargeUsage(ctx.wallet, ctx.scope, {
    parts: [{ key: 'ai.image', quantity: 1 }],
    idempotencyKey: aiImageUsageKey(randomUUID()),
    subject: `${what} for “${title.slice(0, 80)}”`,
    // What OpenAI really counted, kept beside the 9¢ so the price can be checked against it (owner's pick, 11 Nov).
    meta: { postId, model: made.model, ...(made.usage ? { openAi: made.usage } : {}) },
  });
  const size = PICTURE_SIZES[shape];
  return sharp(made.bytes)
    .resize(size.width, size.height, { fit: 'cover', position: 'attention' })
    .jpeg({ quality: 92 })
    .toBuffer();
}

/** What the photo shows: the AI's description from when it wrote the post, else the post itself. */
const photoShows = (p: PostForPictures, prompt: string | null) =>
  prompt ?? p.picture ?? p.hook ?? p.words.slice(0, 400);

/**
 * OpenAI's whole graphic, words and all (decision 40), kept only when the check passed it; null otherwise, with how
 * the try went.
 */
async function tryGraphic(
  ctx: AddonScopeContext,
  postId: string,
  p: PostForPictures,
  design: Design,
  prompt: string | null,
  ask: string | null,
): Promise<{
  readonly picture: Drawn | null;
  readonly graphic: GraphicTry & { problems?: string[]; photo?: string[] };
}> {
  const page = design.pages[0]!;
  let bytes: Buffer;
  try {
    bytes = await openAiPicture(
      ctx,
      postId,
      p.title,
      graphicPromptFor({
        shows: photoShows(p, prompt),
        page,
        colors: design,
        ask,
        shape: pictureShapeOf(p.network),
      }),
      'OpenAI graphic',
      pictureShapeOf(p.network),
    );
  } catch (e) {
    if (e instanceof PictureError && !e.retryable && !e.refused) throw e;
    if (!(e instanceof PictureError)) throw e;
    ctx.log.warn(
      { err: e, postId },
      'OpenAI’s graphic couldn’t be made; the words are drawn over a photo',
    );
    return { picture: null, graphic: { tried: true, passed: false } };
  }
  const check = await checkPictures(ctx, [{ bytes, photo: true }], [graphicToCheck(page)]);
  if (check?.passes)
    return { picture: { bytes, mimeType: 'image/jpeg' }, graphic: { tried: true, passed: true } };
  ctx.log.info(
    { postId, problems: check?.problems },
    'OpenAI’s graphic failed its check; the words are drawn over a photo',
  );
  return {
    picture: null,
    graphic: {
      tried: true,
      passed: false,
      ...(check ? { problems: check.problems } : {}),
      ...(check?.photo?.length ? { photo: check.photo } : {}),
    },
  };
}

/** Why a picture didn't work, in words a person can read. */
function pictureFailure(e: unknown): string {
  if (e instanceof PictureError) return e.message.slice(0, 300);
  if (e instanceof AiAskError) return aiRefusal(e).message.slice(0, 300);
  return 'Something went wrong making the picture. Press Make it again to try once more.';
}

/**
 * Posts not up yet whose AI pictures were made before they'd be made now, each queued to have them made again, the
 * way it had them (designed or photo), keeping its words:
 *
 * - Instagram's not in its shape (the owner, 15 Nov: "fix that and then redo all instagram images");
 * - photo-style ones on any network made before the check looked for a photo's mistakes, like a blank screen in
 *   someone's hand (the owner, 15 Nov), so their photos are made again under it;
 * - photo-style ones made under that first check that still failed it, made again under the stricter one (the
 *   owner's pick, 16 Nov);
 * - photo-style ones that passed an older check, checked again under this one first (`recheck`), and made again only
 *   when they fail it (the owner, 17 Nov: a laptop bent out of shape passed check 3).
 *
 * A picture made since says its shape and its check in its design, so this finds nothing once they're done. It runs
 * after any post's pictures are made, with the weekly read, and when the add-on comes on. Hidden posts wait until
 * they're shown again; people's own pictures are left alone.
 */
export async function remakeLeft(ctx: AddonScopeContext, exceptPostId: string | null = null) {
  const left = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ id: string; way: 'design' | 'photo'; recheck: boolean }>(
      tx,
      sql`select c.record_id as id, c.picture_way as way,
            (c.picture_way = 'photo'
              and (c.network <> 'instagram'
                or coalesce(c.design ->> 'shape', '4:5') = ${INSTAGRAM_PICTURE_SHAPE})
              and coalesce((c.design ->> 'checked')::int, 1) >= 2
              and coalesce(c.design -> 'check' ->> 'passes', 'true') <> 'false') as recheck
          from addon_socialcontent.content c
          join app.custom_records r on r.id = c.record_id and r.archived_at is null
          where c.workspace_id = ${ctx.scope.workspaceId}
            and c.state in ('draft', 'ready', 'failed') and c.hidden_at is null
            and c.picture_way in ('design', 'photo') and c.picture_state = 'made'
            and c.format in ('photo', 'carousel')
            and ((c.network = 'instagram'
                and coalesce(c.design ->> 'shape', '4:5') <> ${INSTAGRAM_PICTURE_SHAPE})
              or (c.picture_way = 'photo'
                and coalesce((c.design ->> 'checked')::int, 1) < ${PICTURE_CHECK_VERSION}))
            and c.record_id <> ${exceptPostId ?? '00000000-0000-0000-0000-000000000000'}::uuid
          order by c.post_at nulls last
          limit 50`,
    ),
  );
  for (const [i, l] of left.entries())
    await asWorker(ctx.db, ctx.scope, (tx) =>
      scheduleAddonJob(
        tx,
        { id: ctx.manifest.id, generation: ctx.generation },
        {
          kind: PICTURES_JOB,
          dedupeKey: `${PICTURES_JOB}:${l.id}`,
          // A little apart, so a month of posts doesn't ask the AI all at once.
          runAt: new Date(Date.now() + i * REWRITE_GAP_MS),
          payload: {
            postId: l.id,
            way: l.way,
            prompt: null,
            ask: null,
            ...(l.recheck ? { recheck: true } : {}),
          },
          workspaceId: ctx.scope.workspaceId,
          organizationId: ctx.scope.organizationId,
        },
      ),
    );
  if (left.length)
    ctx.log.info({ posts: left.length }, 'pictures made before queued to be made again');
}

/** The most a kept picture may be to be checked again: a drawn page is well under 2 MB. */
const KEPT_PICTURE_MOST = 20 * 1024 * 1024;

type Pictured = (
  input: Omit<z.input<typeof ContentPicturedInput>, 'workspaceId' | 'postId'>,
) => Promise<unknown>;

/** A kept photo post's pictures that failed the check again, to be made again. */
interface Rechecked {
  /** What the check found; null when a picture had gone, so there was nothing whole to check. */
  readonly check: PictureCheck | null;
  /** The design they were drawn from, kept when only the photo was wrong; null for OpenAI's whole graphic. */
  readonly design: Design | null;
}

/**
 * A photo post's pictures kept under an older check, checked again under this one (the owner, 17 Nov: a laptop bent
 * out of shape passed check 3). Null when they pass, now marked checked under it, or when the check couldn't be asked
 * (the next catch-up tries again). Otherwise what failed and the design they were drawn from, to make them again.
 */
async function recheckKept(
  ctx: AddonScopeContext,
  postId: string,
  pictured: Pictured,
): Promise<Rechecked | null> {
  const [c] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ design: Record<string, unknown> | null; file_ids: string[] }>(
      tx,
      sql`select c.design, c.file_ids from addon_socialcontent.content c
          where c.record_id = ${postId}::uuid and c.workspace_id = ${ctx.scope.workspaceId}
            and c.picture_state = 'made'`,
    ),
  );
  // Already being made again, or failed: nothing kept to check.
  if (!c) return null;
  const stored = c.design as (Partial<Design> & { graphic?: GraphicTry }) | null;
  const pages = stored?.pages ?? [];
  const graphic = stored?.graphic?.passed === true;
  const gone: Rechecked = { check: null, design: null };
  if (!stored || !pages.length || !c.file_ids.length) return gone;
  const pictures: ToCheck[] = [];
  for (const id of c.file_ids) {
    const f = await readFileBytes(ctx, ctx.scope, id, KEPT_PICTURE_MOST);
    if (!f.ok) return gone;
    pictures.push({ bytes: f.bytes, photo: f.mimeType === 'image/jpeg' });
  }
  const logoOn = logoPagesOf(stored);
  const toCheck = graphic
    ? [graphicToCheck(pages[0]!, { logo: logoOn[0] })]
    : pages.map((page, i) =>
        pageToCheck(page, { logo: logoOn[i], ownPhoto: !!ownPhotoOf(stored) && i === 0 }),
      );
  if (toCheck.length !== pictures.length) return gone;
  const check = await checkPictures(ctx, pictures, toCheck);
  if (!check) return null;
  if (check.passes) {
    await pictured({
      state: 'made',
      fileIds: c.file_ids,
      design: { ...c.design, check, checked: PICTURE_CHECK_VERSION },
    });
    return null;
  }
  ctx.log.info(
    { postId, problems: check.problems },
    'a picture kept under an older check failed this one; making it again',
  );
  return {
    check,
    design: graphic
      ? null
      : {
          style: stored.style!,
          font: stored.font!,
          background: stored.background!,
          text: stored.text!,
          accent: stored.accent!,
          photo: stored.photo === true,
          pages,
        },
  };
}

/** The person's own photo, turned the right way up and cut to the post's shape, to design words over (part 6). */
async function ownPhotoFor(
  ctx: AddonScopeContext,
  fileId: string,
  p: PostForPictures,
): Promise<MadePhoto> {
  const f = await readFileBytes(ctx, ctx.scope, fileId, KEPT_PICTURE_MOST);
  if (!f.ok)
    throw new PictureError(
      f.why === 'too_large'
        ? 'Your photo is too big to put words on. Add a smaller one (under 20 MB), then press Put words on it.'
        : 'Your photo isn’t on the post anymore. Add it again, then press Put words on it.',
      false,
    );
  if (!/^image\/(jpeg|png|webp)$/.test(f.mimeType ?? ''))
    throw new PictureError(
      'Words go over a photo: a JPG, PNG or WebP picture. Add one of those, then press Put words on it.',
      false,
    );
  const size = PICTURE_SIZES[pictureShapeOf(p.network)];
  const bytes = await sharp(f.bytes)
    .rotate()
    .resize(size.width, size.height, { fit: 'cover', position: 'attention' })
    .jpeg({ quality: 92 })
    .toBuffer();
  return {
    bytes,
    shows: p.picture ? `the business’s own photo of ${p.picture}` : 'the business’s own photo',
    scene: '',
  };
}

/**
 * `socialcontent.pictures`: one post's AI-made pictures. The design comes first (its words); a photo post's single
 * picture is then OpenAI's whole graphic when one is due and passes the check (decision 40), else a photo OpenAI
 * makes with the words drawn over it (decision 39); a designed one is drawn. Every drawn picture is checked, and
 * designed once more when it fails. With `recheck`, a photo post's kept pictures are checked again first, and made
 * again only when they fail (`recheckKept`).
 */
export const runPictures: AddonJobHandler = async (ctx) => {
  const postId = String(ctx.job.payload['postId'] ?? '');
  const payloadWay = ctx.job.payload['way'];
  const prompt = typeof ctx.job.payload['prompt'] === 'string' ? ctx.job.payload['prompt'] : null;
  const ask = typeof ctx.job.payload['ask'] === 'string' ? ctx.job.payload['ask'] : null;
  const [p] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<PostForPictures & { picture_way: string }>(
      tx,
      sql`select r.name as title, c.network, c.format, c.hook, c.words, c.slides, c.picture, c.state, c.picture_way,
                 c.link_place
          from addon_socialcontent.content c
          join app.custom_records r on r.id = c.record_id and r.archived_at is null
          where c.record_id = ${postId}::uuid and c.workspace_id = ${ctx.scope.workspaceId}`,
    ),
  );
  if (!p || p.state === 'posted' || p.state === 'posting' || !hasPictures(p.format)) return;
  // Words designed over the person's own photo (design tools, part 6): it stays their picture, never OpenAI's.
  const own =
    typeof ctx.job.payload['own'] === 'string' && p.picture_way === 'own'
      ? ctx.job.payload['own']
      : null;
  const asked = own
    ? 'design'
    : payloadWay === 'photo' || payloadWay === 'design'
      ? payloadWay
      : p.picture_way;
  if (asked !== 'photo' && asked !== 'design') return;
  // Without OpenAI's image model here, a photo-style picture is designed instead.
  let way: 'design' | 'photo' = asked === 'photo' && !ctx.pictures ? 'design' : asked;
  const pictured: Pictured = ({ way: changedTo, ...input }) =>
    executeCommand(
      ctx.db,
      contentPictured,
      // An own photo's post keeps its way: the person's own.
      { workspaceId: ctx.scope.workspaceId, postId, ...input, ...(own ? {} : { way: changedTo }) },
      ctx.actor,
      ctx.meta,
    );
  if (own) {
    await pictured({ state: 'making' });
    try {
      const here = await hereOf(ctx);
      const photo = await ownPhotoFor(ctx, own, p);
      const business = await businessText(ctx);
      const design = await askDesign(ctx, here, business, postId, p, ask, photo.shows);
      const done = await drawChecked(ctx, here, business, postId, p, ask, design, photo, true);
      const fileIds = await keepPictures(ctx, postId, p, done.pictures);
      await pictured({
        state: 'made',
        fileIds,
        design: {
          ...done.design,
          ...(done.check ? { check: done.check } : {}),
          ...logoKept(done.logo),
          own,
          shape: pictureShapeOf(p.network),
          checked: PICTURE_CHECK_VERSION,
        } as unknown as Record<string, unknown>,
      });
    } catch (e) {
      const retryable =
        (e instanceof PictureError && e.retryable) || (e instanceof AiAskError && e.retryable);
      if (retryable && ctx.attempt < 3) throw e;
      if (!(e instanceof PictureError) && !(e instanceof AiAskError))
        ctx.log.error({ err: e, postId }, 'words couldn’t be designed over a post’s own photo');
      await pictured({ state: 'failed', failure: pictureFailure(e) });
    }
    return;
  }
  let rechecked: Rechecked | null = null;
  if (ctx.job.payload['recheck'] === true && way === 'photo') {
    rechecked = await recheckKept(ctx, postId, pictured);
    if (!rechecked) return;
  }
  // What a re-check found: the design's problems for the designer, the photo's for the image model. When only the
  // photo was wrong, the same design goes over a new one.
  const fixing = rechecked?.check ?? null;
  const askNow = fixing && designProblems(fixing).length ? fixAsk(fixing, ask) : ask;
  const avoid = fixing?.photo ?? [];
  const keptDesign = fixing && !designProblems(fixing).length ? (rechecked?.design ?? null) : null;
  await pictured({ state: 'making', way });
  try {
    const here = await hereOf(ctx);
    const business = await businessText(ctx);
    const shows = way === 'photo' ? (p.picture ?? photoShows(p, prompt)) : null;
    let design = keptDesign ?? (await askDesign(ctx, here, business, postId, p, askNow, shows));
    let graphic: (GraphicTry & { problems?: string[]; photo?: string[] }) | null = null;
    if (
      !keptDesign &&
      way === 'photo' &&
      p.format !== 'carousel' &&
      fitsGraphic(design.pages[0]!)
    ) {
      if (graphicDue(await graphicsBefore(ctx, postId))) {
        const tried = await tryGraphic(
          ctx,
          postId,
          p,
          design,
          prompt,
          avoid.length ? photoFixAsk(avoid, askNow) : askNow,
        );
        graphic = tried.graphic;
        if (tried.picture) {
          // The logo goes on OpenAI's graphic too, in the corner a drawn page has it (design tools, part 6).
          const logo = await logoFor(ctx, here, 1);
          const picture: Drawn = logo
            ? {
                ...tried.picture,
                bytes: await stampLogo(tried.picture.bytes, logo.bytes, pictureShapeOf(p.network)),
              }
            : tried.picture;
          const fileIds = await keepPictures(ctx, postId, p, [picture]);
          await pictured({
            state: 'made',
            way,
            fileIds,
            design: {
              ...design,
              graphic,
              ...logoKept(logo),
              shape: pictureShapeOf(p.network),
              checked: PICTURE_CHECK_VERSION,
            } as unknown as Record<string, unknown>,
          });
          await remakeLeft(ctx, postId);
          return;
        }
      } else graphic = { tried: false, passed: false };
    }
    // A photo OpenAI makes goes under the words, like a picture made in Canva (decision 39). When it can't be made
    // on the last try, the picture is designed without it rather than left without one.
    let photo: MadePhoto | null = null;
    if (way === 'photo')
      try {
        const scene = photoShows(p, prompt);
        photo = {
          bytes: await openAiPicture(
            ctx,
            postId,
            p.title,
            // A graphic that failed for a mistake in its photo, or a kept photo that failed a re-check: the photo is
            // told to avoid it.
            photoPromptFor(
              scene,
              [...avoid, ...(graphic?.photo ?? [])].length
                ? photoFixAsk([...avoid, ...(graphic?.photo ?? [])], askNow)
                : askNow,
              pictureShapeOf(p.network),
            ),
            'Photo-style picture',
            pictureShapeOf(p.network),
          ),
          shows: shows ?? '',
          scene,
        };
      } catch (e) {
        const again =
          (e instanceof PictureError && e.retryable) || (e instanceof AiAskError && e.retryable);
        if (again && ctx.attempt < 3) throw e;
        if (e instanceof PictureError && !e.retryable && !e.refused) throw e;
        ctx.log.warn(
          { err: e, postId },
          'the photo couldn’t be made; the picture is designed instead',
        );
        way = 'design';
        design = await askDesign(ctx, here, business, postId, p, askNow, null);
      }
    const done = await drawChecked(ctx, here, business, postId, p, askNow, design, photo);
    const fileIds = await keepPictures(ctx, postId, p, done.pictures);
    // The photo under the words is kept too, so its words can be changed by hand later (design tools, part 6).
    const photoFile =
      done.photo && done.design.photo
        ? await keepPicture(
            ctx,
            postId,
            done.photo.bytes,
            `${slug(p.title)}-photo.jpg`,
            'image/jpeg',
          )
        : null;
    await pictured({
      state: 'made',
      way,
      fileIds,
      design: {
        ...done.design,
        ...(done.check ? { check: done.check } : {}),
        ...(graphic ? { graphic } : {}),
        ...(photoFile ? { photoFile } : {}),
        ...logoKept(done.logo),
        shape: pictureShapeOf(p.network),
        checked: PICTURE_CHECK_VERSION,
      } as unknown as Record<string, unknown>,
    });
    await remakeLeft(ctx, postId);
  } catch (e) {
    const retryable =
      (e instanceof PictureError && e.retryable) || (e instanceof AiAskError && e.retryable);
    if (retryable && ctx.attempt < 3) throw e;
    if (!(e instanceof PictureError) && !(e instanceof AiAskError))
      ctx.log.error({ err: e, postId }, 'a post’s picture couldn’t be made');
    await pictured({ state: 'failed', way, failure: pictureFailure(e) });
  }
};
