/**
 * AI pictures in Design Studio (docs/designstudio.md, "AI pictures"): a picture made from a few words, and a picture
 * with its background taken away. Browser-safe and pure: what the editor, the server and the worker all read.
 *
 * How one is made:
 *
 * - **A person asks** (`design.picture.make`, `design.picture.cut_out`), and what they asked for is kept as an "ask"
 *   in the add-on's own table. Its id is the id the picture will have in Your pictures.
 * - **The worker makes it** in a job of its own, since a picture takes up to a couple of minutes: OpenAI's image
 *   model draws one, and a cut-out service takes a background away. Their keys stay in the worker.
 * - **It lands in Your pictures,** through core's `picture.store`, and the ask says it's ready. One that couldn't be
 *   made says why, in words for the person.
 * - **Each one made is charged once** to the business's balance: a picture made at the price of `ai.image`, and a
 *   background removed at the price of `ai.cutout`, which costs less. One that fails isn't.
 */
import { z } from 'zod';
import { PICTURE_PATH } from '../../look/pictures';

export const AI_PICTURE_KINDS = ['make', 'cutout'] as const;
export type AiPictureKind = (typeof AI_PICTURE_KINDS)[number];

/** The shapes a picture can be made in, as the image model draws them. */
export const AI_PICTURE_SHAPES = ['square', 'wide', 'tall'] as const;
export type AiPictureShape = (typeof AI_PICTURE_SHAPES)[number];
export const AI_PICTURE_SHAPE_NAMES: Readonly<Record<AiPictureShape, string>> = {
  square: 'Square',
  wide: 'Wide',
  tall: 'Tall',
};
/** How big each shape comes out, in pixels. */
export const AI_PICTURE_SIZES: Readonly<
  Record<AiPictureShape, { readonly width: number; readonly height: number }>
> = {
  square: { width: 1024, height: 1024 },
  wide: { width: 1536, height: 1024 },
  tall: { width: 1024, height: 1536 },
};

export const AI_PICTURE_STATES = ['waiting', 'ready', 'failed'] as const;
export type AiPictureState = (typeof AI_PICTURE_STATES)[number];

export const AI_PICTURE_LIMITS = {
  /** What a picture should show: a few words at least, and no more than a short paragraph. */
  askLeast: 3,
  askMost: 600,
  /** How many may be waiting at once in a business: each costs money, and they're made one after another. */
  atOnce: 3,
  /** The most the editor asks about at once. */
  listed: 20,
  /** A picture's name in Your pictures. */
  name: 200,
} as const;

/** What a picture made costs the business, in cents: the price of `ai.image` (money/rates.ts), as the screens say it. */
export const AI_PICTURE_CENTS = 9;
export const AI_PICTURE_PRICE = `${AI_PICTURE_CENTS}¢`;
/** What a background removed costs the business, in cents: the price of `ai.cutout` (the owner's pick, 2 Dec 2026). */
export const CUTOUT_CENTS = 3;
export const CUTOUT_PRICE = `${CUTOUT_CENTS}¢`;

/** The line on the price list each kind is charged as. */
export const AI_PICTURE_RATES = {
  make: 'ai.image',
  cutout: 'ai.cutout',
} as const satisfies Record<AiPictureKind, string>;
/** What one of a kind costs the business, in cents. */
export const aiPictureCents = (kind: AiPictureKind): number =>
  kind === 'cutout' ? CUTOUT_CENTS : AI_PICTURE_CENTS;

/** How long the editor waits for one before saying it's taking a while, in milliseconds. */
export const AI_PICTURE_SLOW_MS = 4 * 60_000;
/** After this long with no answer, an ask is taken as lost: the worker never took it up. */
export const AI_PICTURE_LOST_MS = 15 * 60_000;

const flat = (text: string) => text.trim().replace(/\s+/g, ' ');
const short = (text: string, most: number) => {
  const f = flat(text);
  return f.length > most ? `${f.slice(0, most - 1).trimEnd()}…` : f;
};

/** What a made picture is called in Your pictures: "AI picture: a plumber fixing a sink". */
export const aiPictureName = (ask: string): string => `AI picture: ${short(ask, 80)}`;

/** What a picture with its background taken away is called: "Truck (no background)". */
export const cutoutName = (name: string): string =>
  `${short(name, AI_PICTURE_LIMITS.name - 20)} (no background)`;

/** What a made picture says for people who can't see it: what was asked for. */
export const aiPictureWords = (ask: string): string => short(ask, 200);

/**
 * What the image model is asked for. A design's words are typed on top of a picture, so the picture itself carries
 * none: image models still garble them.
 */
export const aiPicturePrompt = (ask: string): string =>
  `${flat(ask)}\n\nIt’s for a small business’s own flyer, social post or sign. No words, letters, numbers, logos or watermarks anywhere in the picture.`;

/** A picture in Your pictures, by its id: where its copy is kept. */
export const libraryPicturePath = (workspaceId: string, pictureId: string): string =>
  `${workspaceId}/${pictureId}.webp`;

/** The id of a picture in Your pictures, from where its copy is kept; null when that isn't one. */
export function libraryPictureId(path: string): string | null {
  if (!PICTURE_PATH.test(path)) return null;
  return path.slice(path.indexOf('/') + 1, -'.webp'.length);
}

/** Why one can't be asked for or made, in words for the person. Clients branch on the rule, never on these. */
export const AI_PICTURE_REFUSALS = {
  notYours:
    'A picture made here is kept in Your pictures, which only people who can change the business’s pages can add to. Ask an owner or admin to make it, or pick a picture that’s already there.',
  tooMany: (n: number) =>
    `${n} pictures are being made already. Wait for one to finish (about a minute), then ask again.`,
  askNeeded: 'Say what the picture should show, in a few words: “a plumber fixing a kitchen sink”.',
  sourceGone:
    'That picture isn’t in Your pictures anymore, so its background can’t be removed. Pick another picture.',
  sourceNotLibrary:
    'Only a picture from Your pictures can have its background removed. To use a free photo, download it and upload it to Your pictures first. The logo is changed in Settings → Workspace.',
  makeOff:
    'AI pictures aren’t set up on HandsFreeOS yet. Upload a picture of your own, or pick a free photo.',
  cutoutOff:
    'Remove background isn’t set up on HandsFreeOS yet. The picture is as it was.',
  turnedDown:
    'The picture AI wouldn’t make that, and nothing was charged. Say it another way, without a real person’s name or a brand, and try again.',
  busy: 'The picture AI is busy just now, so your picture wasn’t made and nothing was charged. Try again in a few minutes.',
  cutoutFailed:
    'The background couldn’t be removed just now, and nothing was charged. Try again in a few minutes.',
  cutoutUnreadable:
    'That picture couldn’t be read, so its background wasn’t removed and nothing was charged. Upload it again, then try once more.',
  cutoutNothing:
    'No background was found to cut away, so the picture is as it was and nothing was charged. A picture of one clear thing, like a person, a product or a truck, works best.',
  full: 'Your pictures is full, so the new picture couldn’t be kept. Remove one you don’t use in Settings → Workspace → Your pictures, then try again.',
  lost: 'That picture took too long and was stopped. Nothing was charged. Try again.',
  gone: 'That isn’t a picture being made in this business. Open the design and look under Pictures.',
} as const;

// ------------------------------------------------------------------------------------------------ what's sent

const uuid = z.uuid();

const Ask = z
  .string()
  .trim()
  .min(AI_PICTURE_LIMITS.askLeast, { error: AI_PICTURE_REFUSALS.askNeeded })
  .max(AI_PICTURE_LIMITS.askMost, {
    error: `Say what the picture should show in under ${AI_PICTURE_LIMITS.askMost} letters.`,
  });

export const DesignPictureMakeInput = z.object({
  workspaceId: uuid,
  ask: Ask.describe(
    'What the picture should show, as you’d tell a photographer or an artist: “a golden retriever being washed in a bright grooming salon, photo”.',
  ),
  shape: z
    .enum(AI_PICTURE_SHAPES)
    .default('square')
    .describe('square, wide (3 by 2) or tall (2 by 3). Left out: square.'),
});

export const DesignPictureCutOutInput = z.object({
  workspaceId: uuid,
  pictureId: uuid.describe('The picture in Your pictures, by its id from read_picture_list.'),
});

/** One ask, as the editor and the Assistant read it. */
export const AiPictureAsk = z.object({
  /** Also the picture's id in Your pictures, once it's ready. */
  id: uuid,
  kind: z.enum(AI_PICTURE_KINDS),
  /** What was asked for; for a cut-out, the name of the picture it was cut from. */
  ask: z.string(),
  shape: z.enum(AI_PICTURE_SHAPES).nullable(),
  /** What the picture is called in Your pictures. */
  name: z.string(),
  status: z.enum(AI_PICTURE_STATES),
  /** Why it couldn't be made, in words for the person; null otherwise. */
  problem: z.string().nullable(),
  /** Once ready: the picture as a design keeps one, to put it on a page. */
  picture: z
    .object({
      from: z.literal('pictures'),
      path: z.string(),
      width: z.int(),
      height: z.int(),
    })
    .nullable(),
  /** For a cut-out: where the picture it was cut from is kept, so the editor swaps the right one. */
  sourcePath: z.string().nullable(),
  askedAt: z.string(),
});
export type AiPictureAsk = z.infer<typeof AiPictureAsk>;

export const DesignPictureAskedOutput = z.object({
  askId: uuid,
  /** The id the picture will have in Your pictures: the ask's own. */
  pictureId: uuid,
  kind: z.enum(AI_PICTURE_KINDS),
  name: z.string(),
  /** What it costs once it's made, in cents. */
  cents: z.int(),
});

export const DesignPictureAsksInput = z.object({
  workspaceId: uuid,
  ids: z
    .array(uuid)
    .max(AI_PICTURE_LIMITS.listed)
    .optional()
    .describe(
      'The asks to read, by askId. Left out: the newest ones in this business, waiting or done.',
    ),
});
export const DesignPictureAsksOutput = z.object({ asks: z.array(AiPictureAsk) });

/** What the worker says of one it finished: made and kept, or why not. System only. */
export const DesignPictureFinishInput = z.object({
  workspaceId: uuid,
  askId: uuid,
  status: z.enum(['ready', 'failed']),
  problem: z.string().trim().min(1).max(400).optional(),
  width: z.int().min(1).max(10_000).optional(),
  height: z.int().min(1).max(10_000).optional(),
});
export const DesignPictureFinishOutput = z.object({ askId: uuid, changed: z.boolean() });

/** What the worker answers when the editor asks what's set up (`design.pictures.can`). */
export const DesignPicturesCanOutput = z.object({
  /** Whether a picture can be made here, and a background removed. */
  make: z.boolean(),
  cutout: z.boolean(),
  /** Why neither can be asked for just now (the balance has run out, say), in words; null otherwise. */
  stopped: z.string().nullable(),
});
export type DesignPicturesCanOutput = z.infer<typeof DesignPicturesCanOutput>;

/** What `design.aipicture.asked` carries, and so what its job is handed. */
export const AiPictureAsked = z.object({ askId: uuid });
