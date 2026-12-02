/**
 * Make it an email (docs/designstudio.md, "A design as an email"), with no database: a newsletter's page read top to
 * bottom into a campaign email's blocks. Words stay words in their look, a filled box with a few words on it is a
 * button, a wide filled box is a band of colour, things side by side are columns, a picture from Your pictures is
 * used as it is, and anything else (words over a photo) is a picture of that part of the page.
 */
import { describe, expect, it } from 'vitest';
import { EmailBlocks, emailBlocksText, type EmailBlock } from '../../src/campaigns/email-blocks';
import type { DesignDoc, DesignLayer } from '../../src/addons/design/doc';
import {
  EMAIL_BUTTON_UNSET,
  emailButtonLinkGuess,
  emailFromDesign,
  fillEmailSlices,
} from '../../src/addons/design/email';
import type { Box } from '../../src/addons/design/layout';

const WS = '11111111-2222-4333-8444-555555555555';
const PIC = `${WS}/99999999-8888-4777-8666-555555555555.webp`;
const PIC2 = `${WS}/99999999-8888-4777-8666-555555555556.webp`;
const PAGE = { width: 816, height: 1056 };

const base = { rotation: 0, opacity: 1, locked: false };
const text = (
  id: string,
  x: number,
  y: number,
  width: number,
  words: string,
  over: Partial<Extract<DesignLayer, { kind: 'text' }>> = {},
): Extract<DesignLayer, { kind: 'text' }> => ({
  ...base,
  id,
  kind: 'text',
  x,
  y,
  width,
  text: words,
  font: 'Poppins',
  size: 16,
  weight: 400,
  italic: false,
  underline: false,
  align: 'left',
  color: '#191d25',
  lineHeight: 1.2,
  spacing: 0,
  ...over,
});
const rect = (
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string | null,
): DesignLayer => ({
  ...base,
  id,
  kind: 'shape',
  shape: 'rect',
  x,
  y,
  width,
  height,
  fill,
  stroke: null,
  strokeWidth: 0,
  radius: 8,
});
const image = (
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  path = PIC,
): DesignLayer => ({
  ...base,
  id,
  kind: 'image',
  x,
  y,
  width,
  height,
  picture: { from: 'pictures', path, width: 1200, height: 800 },
  radius: 0,
});

/** The newsletter, and each thing's box as the editor would measure it. */
function newsletter(): { doc: DesignDoc; boxes: Record<string, Box> } {
  const layers: DesignLayer[] = [
    rect('aaaaaaaa01', 0, 0, 816, 200, '#0e7490'),
    text('aaaaaaaa02', 48, 60, 720, 'Bayou Plumbing News', {
      size: 48,
      weight: 700,
      align: 'center',
      color: '#ffffff',
      font: 'Playfair Display',
    }),
    text('aaaaaaaa03', 48, 260, 720, 'Spring is here, and so are leaky hose bibs.'),
    image('aaaaaaaa04', 48, 380, 340, 227),
    text('aaaaaaaa05', 428, 380, 340, 'Spring tune-ups\n\nWe check every pipe.', {
      size: 20,
      weight: 600,
    }),
    rect('aaaaaaaa06', 428, 500, 200, 48, '#e2572b'),
    text('aaaaaaaa07', 448, 512, 160, 'Book now', { size: 18, align: 'center', color: '#ffffff' }),
    {
      ...base,
      id: 'aaaaaaaa08',
      kind: 'shape',
      shape: 'line',
      x: 48,
      y: 660,
      width: 720,
      height: 1,
      fill: null,
      stroke: '#cccccc',
      strokeWidth: 2,
      radius: 0,
    },
    image('aaaaaaaa09', 0, 700, 816, 300, PIC2),
    text('aaaaaaaa10', 100, 800, 616, 'Meet the crew', { size: 40, color: '#ffffff' }),
  ];
  const heights: Record<string, number> = {
    aaaaaaaa02: 58,
    aaaaaaaa03: 20,
    aaaaaaaa05: 100,
    aaaaaaaa07: 22,
    aaaaaaaa10: 48,
  };
  const boxes: Record<string, Box> = {};
  for (const l of layers)
    boxes[l.id] = {
      x: l.x,
      y: l.y,
      width: l.width,
      height:
        l.kind === 'text'
          ? heights[l.id]!
          : l.kind === 'shape' && l.shape === 'line'
            ? 2
            : l.height,
    };
  return {
    doc: { v: 1, pages: [{ id: 'pppppppp01', background: '#ffffff', layers }] },
    boxes,
  };
}

describe('Make it an email', () => {
  const { doc, boxes } = newsletter();
  const out = emailFromDesign({ doc, page: PAGE, boxes, workspaceId: WS });
  const kinds = out.blocks.map((b) => b.kind);

  it('reads the page top to bottom: a band, words, columns, a line, and a picture of the photo with words on it', () => {
    expect(kinds.filter((k) => k !== 'space')).toEqual([
      'words',
      'words',
      'columns',
      'line',
      'picture',
    ]);
    expect(out.live).toBe(true);
  });

  it('keeps words in their look, scaled to an email’s width, on the band they sit on', () => {
    expect(out.blocks[0]).toMatchObject({
      kind: 'words',
      text: 'Bayou Plumbing News',
      align: 'center',
      // 48 on an 816-wide page is 35 in a 600-wide email.
      size: 35,
      bold: true,
      color: '#ffffff',
      font: 'Playfair Display',
      background: '#0e7490',
    });
    // Small print is never smaller than 14 pixels.
    const body = out.blocks.find((b) => b.kind === 'words' && b.text.startsWith('Spring is here'));
    expect(body).toMatchObject({ size: 14 });
    expect(body).not.toHaveProperty('background');
  });

  it('makes things side by side into columns: the picture as it is, and words over a button in the box’s colour', () => {
    const cols = out.blocks.find((b) => b.kind === 'columns')!;
    if (cols.kind !== 'columns') throw new Error('no columns');
    expect(cols.cells[0]!.blocks).toEqual([
      expect.objectContaining({
        kind: 'picture',
        picture: { path: PIC, width: 1200, height: 800 },
        width: 250,
      }),
    ]);
    expect(cols.cells[1]!.blocks.map((b) => b.kind)).toEqual(['words', 'button']);
    expect(cols.cells[1]!.blocks[1]).toMatchObject({
      label: 'Book now',
      color: '#e2572b',
      look: 'filled',
      url: EMAIL_BUTTON_UNSET,
    });
    expect(out.buttons).toEqual([{ id: cols.cells[1]!.blocks[1]!.id, label: 'Book now' }]);
  });

  it('keeps a line in its colour, and draws words over a photo as a picture of that part of the page', () => {
    expect(out.blocks.find((b) => b.kind === 'line')).toMatchObject({ color: '#cccccc' });
    expect(out.slices).toEqual([
      { key: 's1', box: { x: 0, y: 700, width: 816, height: 300 }, words: 'Meet the crew' },
    ]);
    expect(out.blocks.at(-1)).toMatchObject({
      kind: 'picture',
      picture: { slice: 's1' },
      width: 600,
      words: '',
      alt: 'Meet the crew',
    });
  });

  it('turns gaps between rows into spaces, never the room blocks already leave', () => {
    const spaces = out.blocks.filter((b) => b.kind === 'space');
    expect(spaces.length).toBeGreaterThan(0);
    for (const s of spaces) expect(s).toMatchObject({ height: expect.any(Number) });
    // The heading ends at 118 and its band at 200, and the words start at 260: the band keeps its room below the
    // heading (82 units is 60 pixels, less the 12 blocks leave), then 60 units is 44 pixels.
    expect(out.blocks.slice(1, 3)).toEqual([
      expect.objectContaining({ kind: 'space', height: 48, background: '#0e7490' }),
      expect.objectContaining({ kind: 'space', height: 32 }),
    ]);
    expect(out.blocks[2]).not.toHaveProperty('background');
  });

  it('puts each picture in its place and each button where it was said to go, ready to keep', () => {
    const blocks = fillEmailSlices(
      out.blocks,
      { s1: { path: `${WS}/99999999-8888-4777-8666-555555555557.webp`, width: 1200, height: 441 } },
      { [out.buttons[0]!.id]: 'https://bayouplumbing.com/book' },
    );
    const parsed = EmailBlocks.safeParse(blocks);
    expect(parsed.success).toBe(true);
    expect(emailBlocksText(blocks)).toContain('Book now: https://bayouplumbing.com/book');
    // A slice that wasn't kept is left out, and columns left with one column become its blocks.
    const without = fillEmailSlices(out.blocks, {});
    expect(without.some((b) => b.kind === 'picture' && b.picture.path.includes('5557'))).toBe(
      false,
    );
  });

  it('makes a design of only pictures into pictures, and says no words came out', () => {
    const only = emailFromDesign({
      doc: {
        v: 1,
        pages: [
          {
            id: 'pppppppp01',
            background: '#fef3c7',
            layers: [image('aaaaaaaa01', 0, 0, 816, 400)],
          },
        ],
      },
      page: PAGE,
      boxes: { aaaaaaaa01: { x: 0, y: 0, width: 816, height: 400 } },
      workspaceId: WS,
    });
    expect(only.live).toBe(false);
    // The page's own colour is a band behind everything.
    expect(only.blocks[0]).toMatchObject({ kind: 'picture', background: '#fef3c7' });
  });

  it('keeps the blanks a campaign fills, leaves the others out, and reads a picture’s blank as its default', () => {
    const layers: DesignLayer[] = [
      text(
        'aaaaaaaa01',
        48,
        40,
        700,
        'Hi {{person.first_name | default:"there"}}, from {{company.name}}',
      ),
      // Nothing a campaign can fill: it has nothing left to say in an email.
      text('aaaaaaaa02', 48, 100, 700, '{{person.address}}'),
      // Turned words become a picture, which can't say a name.
      text('aaaaaaaa03', 48, 200, 700, 'Thanks, {{person.first_name | default:"neighbor"}}!', {
        rotation: 8,
      }),
    ];
    const made = emailFromDesign({
      doc: { v: 1, pages: [{ id: 'pppppppp01', background: '#ffffff', layers }] },
      page: PAGE,
      boxes: {
        aaaaaaaa01: { x: 48, y: 40, width: 700, height: 20 },
        aaaaaaaa02: { x: 48, y: 100, width: 700, height: 20 },
        aaaaaaaa03: { x: 40, y: 190, width: 716, height: 120 },
      },
      workspaceId: WS,
    });
    expect(made.blanks).toBe(true);
    const words = made.blocks.filter((b) => b.kind === 'words');
    expect(words.map((b) => b.text)).toEqual(['Hi {{person.first_name | default:"there"}}, from']);
    expect(made.slices.map((s) => s.words)).toEqual(['Thanks, neighbor!']);
    // A design with no blanks says so, so the box has nothing to explain.
    expect(out.blanks).toBe(false);
  });

  it('draws a turned thing, the logo, and another business’s picture as pictures of the page', () => {
    const turned = text('aaaaaaaa01', 100, 100, 300, 'Sale!', { rotation: -12 });
    const logo: DesignLayer = {
      ...base,
      id: 'aaaaaaaa02',
      kind: 'image',
      x: 100,
      y: 300,
      width: 200,
      height: 80,
      picture: { from: 'logo', path: `${WS}/logo.png`, width: 400, height: 160 },
      radius: 0,
    };
    const res = emailFromDesign({
      doc: { v: 1, pages: [{ id: 'pppppppp01', background: '#ffffff', layers: [turned, logo] }] },
      page: PAGE,
      boxes: {
        aaaaaaaa01: { x: 100, y: 90, width: 300, height: 70 },
        aaaaaaaa02: { x: 100, y: 300, width: 200, height: 80 },
      },
      workspaceId: WS,
    });
    expect(res.slices).toHaveLength(2);
    expect(res.blocks.filter((b) => b.kind === 'picture')).toHaveLength(2);
  });
});

describe('where a button goes', () => {
  it('calls a phone number on it, writes to an email on it, and opens the website otherwise', () => {
    expect(emailButtonLinkGuess('Call (504) 555-0134', null)).toBe('tel:5045550134');
    expect(emailButtonLinkGuess('Email hi@bayou.com', null)).toBe('mailto:hi@bayou.com');
    expect(emailButtonLinkGuess('Book now', 'https://bayou.com')).toBe('https://bayou.com');
    expect(emailButtonLinkGuess('Book now', null)).toBe(EMAIL_BUTTON_UNSET);
  });
});

// The blocks' type is the campaign's: what comes out goes straight into a campaign email.
const _typed: EmailBlock[] = fillEmailSlices([], {});
void _typed;
