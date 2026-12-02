/**
 * AI pictures in Design Studio (docs/designstudio.md, "AI pictures"), with no database: what a picture is called and
 * asked for, where it's kept, what may be asked, and that the Assistant can ask for both and always waits for a yes
 * before the business is charged.
 */
import { describe, expect, it } from 'vitest';
import {
  AI_PICTURE_CENTS,
  AI_PICTURE_LIMITS,
  AI_PICTURE_PRICE,
  AI_PICTURE_RATES,
  AI_PICTURE_REFUSALS,
  AI_PICTURE_SHAPES,
  AI_PICTURE_SIZES,
  aiPictureCents,
  aiPictureName,
  aiPicturePrompt,
  aiPictureWords,
  CUTOUT_CENTS,
  CUTOUT_PRICE,
  cutoutName,
  DesignPictureCutOutInput,
  DesignPictureFinishInput,
  DesignPictureMakeInput,
  libraryPictureId,
  libraryPicturePath,
} from '../../src/addons/design/aipictures';
import { DesignPicture } from '../../src/addons/design/doc';
import { designAddon } from '../../src/addons/design/manifest';
import { designAddonServer } from '../../src/addons/design/server';
import { DESIGN_WORDS } from '../../src/addons/design/words';
import { SEED_CARD, unitPriceCents } from '../../src/money/rates';

const WS = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';

describe('what an AI picture is called and asked for', () => {
  it('is named for what was asked, shortened to fit', () => {
    expect(aiPictureName('  a plumber   fixing a sink ')).toBe(
      'AI picture: a plumber fixing a sink',
    );
    const long = aiPictureName('word '.repeat(100));
    expect(long.length).toBeLessThanOrEqual(AI_PICTURE_LIMITS.name);
    expect(long.endsWith('…')).toBe(true);
    expect(aiPictureWords('a\nplumber')).toBe('a plumber');
  });

  it('names a cut-out after the picture it was cut from, inside the library’s limit', () => {
    expect(cutoutName('Truck')).toBe('Truck (no background)');
    const long = cutoutName('x'.repeat(400));
    expect(long.length).toBeLessThanOrEqual(AI_PICTURE_LIMITS.name);
    expect(long.endsWith(' (no background)')).toBe(true);
  });

  it('asks the image model for a picture with no words on it', () => {
    const prompt = aiPicturePrompt('  A red truck\n outside a house ');
    expect(prompt.startsWith('A red truck outside a house')).toBe(true);
    expect(prompt).toMatch(/No words, letters, numbers, logos or watermarks/);
  });

  it('is drawn in three shapes, each the size the image model makes', () => {
    expect([...AI_PICTURE_SHAPES]).toEqual(['square', 'wide', 'tall']);
    expect(AI_PICTURE_SIZES).toEqual({
      square: { width: 1024, height: 1024 },
      wide: { width: 1536, height: 1024 },
      tall: { width: 1024, height: 1536 },
    });
  });
});

describe('where it’s kept', () => {
  it('is the picture’s own place in Your pictures, which a design can show', () => {
    const path = libraryPicturePath(WS, ID);
    expect(path).toBe(`${WS}/${ID}.webp`);
    expect(libraryPictureId(path)).toBe(ID);
    expect(
      DesignPicture.safeParse({ from: 'pictures', path, width: 1024, height: 1024 }).success,
    ).toBe(true);
  });

  it('knows a place that isn’t one', () => {
    for (const path of ['', 'logo.png', `${WS}/logo/${ID}.png`, `${WS}/${ID}.png`, `../${ID}.webp`])
      expect(libraryPictureId(path), path).toBeNull();
  });
});

describe('what may be asked', () => {
  it('takes a few words and a shape, square unless said', () => {
    const made = DesignPictureMakeInput.parse({ workspaceId: WS, ask: '  a fence being painted ' });
    expect(made).toEqual({ workspaceId: WS, ask: 'a fence being painted', shape: 'square' });
    expect(
      DesignPictureMakeInput.parse({ workspaceId: WS, ask: 'a fence', shape: 'wide' }).shape,
    ).toBe('wide');
  });

  it('refuses no words, too many, and a shape there isn’t, saying what to do', () => {
    const none = DesignPictureMakeInput.safeParse({ workspaceId: WS, ask: '  ' });
    expect(none.success).toBe(false);
    expect(none.error!.issues[0]!.message).toBe(AI_PICTURE_REFUSALS.askNeeded);
    const long = DesignPictureMakeInput.safeParse({
      workspaceId: WS,
      ask: 'x'.repeat(AI_PICTURE_LIMITS.askMost + 1),
    });
    expect(long.error!.issues[0]!.message).toContain(String(AI_PICTURE_LIMITS.askMost));
    expect(
      DesignPictureMakeInput.safeParse({ workspaceId: WS, ask: 'a fence', shape: 'round' }).success,
    ).toBe(false);
  });

  it('removes a background only from a picture named by its id', () => {
    expect(DesignPictureCutOutInput.safeParse({ workspaceId: WS, pictureId: ID }).success).toBe(
      true,
    );
    expect(
      DesignPictureCutOutInput.safeParse({ workspaceId: WS, pictureId: 'the logo' }).success,
    ).toBe(false);
  });

  it('lets the worker say how one ended, with why in words', () => {
    expect(
      DesignPictureFinishInput.safeParse({
        workspaceId: WS,
        askId: ID,
        status: 'failed',
        problem: AI_PICTURE_REFUSALS.busy,
      }).success,
    ).toBe(true);
    expect(
      DesignPictureFinishInput.safeParse({ workspaceId: WS, askId: ID, status: 'waiting' }).success,
    ).toBe(false);
    // Every refusal fits what an ask keeps.
    for (const [key, words] of Object.entries(AI_PICTURE_REFUSALS)) {
      const said = typeof words === 'function' ? words(3) : words;
      expect(said.length, key).toBeLessThanOrEqual(400);
      expect(said, key).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
    }
  });
});

describe('what it costs', () => {
  it('is the price of ai.image for a picture made, as the screens say it', () => {
    expect(AI_PICTURE_CENTS).toBe(unitPriceCents(SEED_CARD, 'ai.image'));
    expect(AI_PICTURE_PRICE).toBe(`${AI_PICTURE_CENTS}¢`);
    expect(aiPictureCents('make')).toBe(AI_PICTURE_CENTS);
    expect(DESIGN_WORDS.editor.aiPictures.make(AI_PICTURE_PRICE)).toContain(AI_PICTURE_PRICE);
  });

  it('is the price of ai.cutout for a background removed, which costs less', () => {
    expect(CUTOUT_CENTS).toBe(unitPriceCents(SEED_CARD, 'ai.cutout'));
    expect(CUTOUT_PRICE).toBe(`${CUTOUT_CENTS}¢`);
    expect(aiPictureCents('cutout')).toBe(CUTOUT_CENTS);
    expect(CUTOUT_CENTS).toBeLessThan(AI_PICTURE_CENTS);
    expect(DESIGN_WORDS.editor.aiPictures.cutOut(CUTOUT_PRICE)).toContain(CUTOUT_PRICE);
    // Each kind is charged on its own line of the price list.
    expect(AI_PICTURE_RATES).toEqual({ make: 'ai.image', cutout: 'ai.cutout' });
  });
});

describe('the add-on’s side of it', () => {
  const commands = designAddonServer.commands ?? [];
  const queries = designAddonServer.queries ?? [];
  const command = (name: string) => commands.find((c) => c.name === name)!;

  it('keeps asks in a table of its own, with a job to make each', () => {
    expect(designAddon.tables).toContain('picture_asks');
    expect(designAddon.jobs).toContain('design.aipicture');
    expect(designAddon.events?.consumes).toContain('design.aipicture.asked');
    expect(designAddon.events?.emits).toEqual(
      expect.arrayContaining(['design.aipicture.asked', 'design.aipicture.finished']),
    );
  });

  it('lets the Assistant ask for both, always with a yes first, and read how they went', () => {
    for (const [name, price] of [
      ['design.picture.make', AI_PICTURE_PRICE],
      ['design.picture.cut_out', CUTOUT_PRICE],
    ] as const) {
      const c = command(name);
      // It spends the business's money.
      expect(c.risk, name).toBe(2);
      expect(c.ai?.autonomy, name).toBe('confirm');
      expect(c.ai?.description, name).toContain(price);
      expect(c.permission, name).toBe('design.use');
    }
    expect(queries.find((q) => q.name === 'design.picture.asks')?.ai?.tool).toBe(
      'design_read_ai_pictures',
    );
  });

  it('shows the Assistant’s card what will be made and what it costs', () => {
    const card = command('design.picture.make').ai!.card!(
      {},
      { ask: 'a red truck', shape: 'wide' },
    )!;
    expect(card.title).toBe(DESIGN_WORDS.editor.aiPictures.cardMake);
    expect(card.lines.map((l) => l.value)).toEqual([
      'a red truck',
      'Wide',
      DESIGN_WORDS.editor.aiPictures.cardCostValue,
    ]);
    const cut = command('design.picture.cut_out').ai!.card!({ name: 'Truck (no background)' }, {})!;
    expect(cut.lines[0]!.value).toBe('Truck (no background)');
    expect(cut.lines.at(-1)!.value).toBe(DESIGN_WORDS.editor.aiPictures.cardCutOutCostValue);
    expect(cut.lines.at(-1)!.value).toContain(CUTOUT_PRICE);
  });

  it('keeps the worker’s word on a finished picture to the worker', () => {
    const finish = command('design.picture.finish');
    expect(finish.actors).toEqual(['system']);
    expect(finish.ai).toBeUndefined();
    expect(finish.permission).toBeNull();
  });
});
