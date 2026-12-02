/**
 * AI pictures (docs/designstudio.md, "AI pictures"; ../aipictures.ts): asking for a picture made from a few words,
 * asking for a picture's background to be taken away, reading how each came out, and the worker's word on one it
 * finished.
 *
 * Asking only writes the ask down and says so (`design.aipicture.asked`); the worker makes the picture in a job of
 * its own and keeps it in Your pictures. So a person who asks must be someone who could add a picture there
 * themselves, and the library must have room. Nothing is charged here: the worker charges a picture once it's made.
 */
import { randomUUID } from 'node:crypto';
import { and, count, eq } from 'drizzle-orm';
import { rows, sql } from '@hfos/db/client';
import { uuidArray } from '../../../calendar/load';
import { canAddPictures, pictureLibraryFull, picturesKept } from '../../../commands/picture';
import { HfosError } from '../../../errors';
import { userIdOf } from '../../../kernel/actor';
import type { CommandContext } from '../../../kernel/types';
import { PICTURE_LIBRARY_MAX } from '../../../look/pictures';
import { defineAddonCommand, defineAddonQuery } from '../../server';
import {
  AI_PICTURE_LIMITS,
  AI_PICTURE_LOST_MS,
  AI_PICTURE_PRICE,
  AI_PICTURE_REFUSALS as R,
  AI_PICTURE_SHAPE_NAMES,
  aiPictureCents,
  aiPictureName,
  CUTOUT_PRICE,
  cutoutName,
  DesignPictureAskedOutput,
  DesignPictureAsksInput,
  DesignPictureAsksOutput,
  DesignPictureCutOutInput,
  DesignPictureFinishInput,
  DesignPictureFinishOutput,
  DesignPictureMakeInput,
  type AiPictureAsk,
  type AiPictureKind,
  type AiPictureShape,
  type AiPictureState,
} from '../aipictures';
import { designAddon } from '../manifest';
import { pictureAsks } from '../tables';
import { DESIGN_WORDS as W } from '../words';
import { inWorkspace, type Ctx } from './common';

const str = (v: unknown, key: string) => String((v as Record<string, unknown>)?.[key] ?? '');
const PICTURES_PATH = 'settings/workspace';

/** Whoever asks must be someone who could add a picture to Your pictures themselves, with room there for it. */
async function mayAsk(ctx: CommandContext, name: string, how: string): Promise<void> {
  if (ctx.actor.type === 'human' && !canAddPictures(ctx.scope))
    throw HfosError.rule('design_picture_forbidden', 403, R.notYours);
  const ws = ctx.scope.workspaceId!;
  const [waiting] = await ctx.tx
    .select({ n: count() })
    .from(pictureAsks)
    .where(and(eq(pictureAsks.workspaceId, ws), eq(pictureAsks.status, 'waiting')));
  const coming = waiting?.n ?? 0;
  if (coming >= AI_PICTURE_LIMITS.atOnce)
    throw HfosError.rule('design_pictures_waiting', 429, R.tooMany(coming));
  // Each one waiting takes a place in the library once it's made.
  if ((await picturesKept(ctx)) + coming >= PICTURE_LIBRARY_MAX)
    throw pictureLibraryFull(name, how);
}

/**
 * Asks nobody took up are let go, so they don't hold the next ones back: the worker picks one up within seconds, and
 * one still waiting after a quarter of an hour was lost with a worker that stopped.
 */
async function letGoOfLost(ctx: CommandContext): Promise<void> {
  // As text: a query written by hand takes no Date.
  const before = new Date(Date.now() - AI_PICTURE_LOST_MS).toISOString();
  await rows(
    ctx.tx,
    sql`update addon_design.picture_asks
          set status = 'failed', problem = ${R.lost}, done_at = now()
        where workspace_id = ${ctx.scope.workspaceId!} and status = 'waiting'
          and asked_at < ${before}::timestamptz`,
  );
}

async function ask(
  ctx: CommandContext,
  row: {
    readonly kind: AiPictureKind;
    readonly ask: string;
    readonly shape: AiPictureShape | null;
    readonly sourcePath: string | null;
    readonly name: string;
  },
) {
  const id = randomUUID();
  await ctx.tx.insert(pictureAsks).values({
    id,
    workspaceId: ctx.scope.workspaceId!,
    ...row,
    askedBy: userIdOf(ctx.actor),
  });
  await ctx.emit({
    type: 'design.aipicture.asked',
    entityType: 'design_picture',
    entityId: id,
    payload: { askId: id, kind: row.kind },
    after: { name: row.name },
  });
  return { askId: id, pictureId: id, kind: row.kind, name: row.name, cents: aiPictureCents(row.kind) };
}

export const designPictureMake = defineAddonCommand(designAddon, {
  name: 'design.picture.make',
  description:
    'Make a picture with AI, from a few words on what it should show, in a square, wide or tall shape. It takes about a minute, is kept in Your pictures, and is charged to the business’s balance once it’s made. For people who may add to Your pictures.',
  // It spends the business's money, so it always waits for a person's OK.
  risk: 2,
  input: DesignPictureMakeInput,
  output: DesignPictureAskedOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_make_picture',
    description: `Make a picture with AI for a design: ask says what it should show, as you’d tell a photographer or an artist (“a golden retriever being washed in a bright grooming salon, photo”), and shape is square, wide or tall. It costs the business ${AI_PICTURE_PRICE} once it’s made, takes about a minute, and is kept in Your pictures. It comes without words: put words on the design with design_change_design. Read design_read_ai_pictures with the askId to see when it’s ready, then put it on a design with an add_picture step and its pictureId. For people who may add to Your pictures. Asks the person first.`,
    autonomy: 'confirm',
    keywords: [
      'make a picture',
      'ai picture',
      'generate an image',
      'draw a picture',
      'a photo of',
      'illustration',
    ],
    what: 'Make a picture with AI',
    card: (_rehearsed, input) => ({
      title: W.editor.aiPictures.cardMake,
      lines: [
        { label: W.editor.aiPictures.cardShows, value: str(input, 'ask') },
        {
          label: W.editor.aiPictures.cardShape,
          value:
            AI_PICTURE_SHAPE_NAMES[(str(input, 'shape') || 'square') as AiPictureShape] ??
            AI_PICTURE_SHAPE_NAMES.square,
        },
        { label: W.editor.aiPictures.cardCost, value: W.editor.aiPictures.cardCostValue },
      ],
    }),
    outcome: () => ({ words: W.editor.aiPictures.asked, path: PICTURES_PATH }),
  },
  emits: ['design.aipicture.asked'],
  async handler(ctx, input) {
    await letGoOfLost(ctx);
    const name = aiPictureName(input.ask);
    await mayAsk(ctx, 'your picture', 'make');
    return ask(ctx, { kind: 'make', ask: input.ask, shape: input.shape, sourcePath: null, name });
  },
});

export const designPictureCutOut = defineAddonCommand(designAddon, {
  name: 'design.picture.cut_out',
  description:
    'Remove a picture’s background: a picture from Your pictures is cut out of what’s behind it, and kept beside the first one as a new picture, see-through where the background was. It takes about half a minute and is charged to the business’s balance once it’s done. For people who may add to Your pictures.',
  risk: 2,
  input: DesignPictureCutOutInput,
  output: DesignPictureAskedOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_remove_background',
    description: `Remove the background of a picture in Your pictures (pictureId from read_picture_list): what the picture is of is kept, and what’s behind it is made see-through. The result is a new picture in Your pictures, named after the first with “(no background)”; the first stays as it is. It costs the business ${CUTOUT_PRICE} once it’s done and takes about half a minute. Read design_read_ai_pictures with the askId to see when it’s ready; to use it on a design, change the picture there with a change step and its pictureId. Only pictures in Your pictures: not a free photo, and not the logo. For people who may add to Your pictures. Asks the person first.`,
    autonomy: 'confirm',
    keywords: ['remove background', 'cut out', 'transparent background', 'no background'],
    what: 'Remove a picture’s background',
    card: (rehearsed) => ({
      title: W.editor.aiPictures.cardCutOut,
      lines: [
        {
          label: W.editor.aiPictures.cardNew,
          value: str(rehearsed, 'name'),
        },
        { label: W.editor.aiPictures.cardFirst, value: W.editor.aiPictures.cardFirstValue },
        { label: W.editor.aiPictures.cardCost, value: W.editor.aiPictures.cardCutOutCostValue },
      ],
    }),
    outcome: () => ({ words: W.editor.aiPictures.cutOutAsked, path: PICTURES_PATH }),
  },
  emits: ['design.aipicture.asked'],
  async handler(ctx, input) {
    await letGoOfLost(ctx);
    const [source] = await rows<{ name: string; path: string }>(
      ctx.tx,
      sql`select p.name, p.path from app.design_pictures p
          where p.workspace_id = ${ctx.scope.workspaceId!} and p.id = ${input.pictureId}
            and p.status = 'ready' and p.removed_at is null and p.path is not null`,
    );
    if (!source) throw HfosError.rule('design_picture_gone', 404, R.sourceGone);
    const name = cutoutName(source.name);
    await mayAsk(ctx, 'its background', 'remove');
    return ask(ctx, {
      kind: 'cutout',
      ask: source.name.slice(0, AI_PICTURE_LIMITS.askMost),
      shape: null,
      sourcePath: source.path,
      name,
    });
  },
});

export const designPictureFinish = defineAddonCommand(designAddon, {
  name: 'design.picture.finish',
  description:
    'Design Studio’s own word on an AI picture it finished: made and kept in Your pictures, or why it couldn’t be, in words for the person. One already finished is left as it was.',
  risk: 0,
  input: DesignPictureFinishInput,
  output: DesignPictureFinishOutput,
  permission: null,
  scope: inWorkspace,
  emits: ['design.aipicture.finished'],
  actors: ['system'],
  async handler(ctx, input) {
    const done = await rows<{ id: string; kind: AiPictureKind; name: string }>(
      ctx.tx,
      sql`update addon_design.picture_asks
            set status = ${input.status},
                problem = ${input.status === 'failed' ? (input.problem ?? R.busy) : null},
                width = ${input.status === 'ready' ? (input.width ?? null) : null},
                height = ${input.status === 'ready' ? (input.height ?? null) : null},
                done_at = now()
          where id = ${input.askId} and workspace_id = ${ctx.scope.workspaceId!} and status = 'waiting'
          returning id, kind, name`,
    );
    const [row] = done;
    if (row)
      await ctx.emit({
        type: 'design.aipicture.finished',
        entityType: 'design_picture',
        entityId: row.id,
        payload: { askId: row.id, kind: row.kind, status: input.status },
        after: { name: row.name, status: input.status },
      });
    return { askId: input.askId, changed: !!row };
  },
});

type AskRow = {
  id: string;
  kind: AiPictureKind;
  ask: string;
  shape: AiPictureShape | null;
  name: string;
  status: AiPictureState;
  problem: string | null;
  source_path: string | null;
  asked_at: string;
  path: string | null;
  width: number | null;
  height: number | null;
};

const askOut = (r: AskRow): AiPictureAsk => {
  // Taken as lost once nobody could still be making it, whatever the row says: the next ask writes that down.
  const lost =
    r.status === 'waiting' && Date.now() - new Date(r.asked_at).getTime() > AI_PICTURE_LOST_MS;
  return {
    id: r.id,
    kind: r.kind,
    ask: r.ask,
    shape: r.shape,
    name: r.name,
    status: lost ? 'failed' : r.status,
    problem: lost ? R.lost : r.problem,
    picture:
      r.status === 'ready' && r.path && r.width && r.height
        ? { from: 'pictures', path: r.path, width: r.width, height: r.height }
        : null,
    sourcePath: r.source_path,
    askedAt: new Date(r.asked_at).toISOString(),
  };
};

/** The asks named, or the newest in the business: each with its picture once that's in Your pictures. */
export async function readAsks(ctx: Ctx, ids: readonly string[] | undefined): Promise<AiPictureAsk[]> {
  const ws = ctx.scope.workspaceId!;
  const list = await rows<AskRow>(
    ctx.tx,
    sql`select a.id, a.kind, a.ask, a.shape, a.name, a.status, a.problem, a.source_path,
          a.asked_at::text as asked_at, p.path, p.width, p.height
        from addon_design.picture_asks a
        left join app.design_pictures p
          on p.id = a.id and p.workspace_id = a.workspace_id and p.status = 'ready' and p.removed_at is null
        where a.workspace_id = ${ws}
          and (${ids ? uuidArray(ids) : null}::uuid[] is null or a.id = any(${ids ? uuidArray(ids) : null}::uuid[]))
        order by a.asked_at desc, a.id
        limit ${AI_PICTURE_LIMITS.listed}`,
  );
  return list.map(askOut);
}

export const designPictureAsks = defineAddonQuery(designAddon, {
  name: 'design.picture.asks',
  description:
    'The AI pictures asked for in this business, the newest first, or the ones named: each one waiting, ready (with its picture in Your pictures) or not made, with why.',
  input: DesignPictureAsksInput,
  output: DesignPictureAsksOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_read_ai_pictures',
    description:
      'See how the AI pictures asked for came out (ids: the askIds from design_make_picture or design_remove_background; left out, the newest in the business). Each is waiting (about a minute for a new picture, half a minute for a background), ready (its id is then the pictureId to use in an add_picture step, or in a change step to swap a picture), or failed with why, in words to pass on. Nothing is charged for one that failed.',
    keywords: ['is the picture ready', 'ai picture', 'background removed'],
    answer: (output) => ({
      pictures: ((output as { asks?: AiPictureAsk[] }).asks ?? []).map((a) => ({
        askId: a.id,
        is: a.kind === 'make' ? 'a picture made by AI' : 'a picture with its background removed',
        name: a.name,
        status: a.status,
        ...(a.status === 'ready' && a.picture
          ? { pictureId: a.id, width: a.picture.width, height: a.picture.height }
          : {}),
        ...(a.problem ? { why: a.problem } : {}),
        ...(a.kind === 'make' ? { asked: a.ask } : {}),
      })),
    }),
  },
  async handler(ctx, input) {
    return { asks: await readAsks(ctx, input.ids) };
  },
});

export const designPictureCommands = [designPictureMake, designPictureCutOut, designPictureFinish];
export const designPictureQueries = [designPictureAsks];
