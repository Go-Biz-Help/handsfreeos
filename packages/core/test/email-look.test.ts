/**
 * How a business's emails look (design tools, part 5; core's look/email.ts and campaigns/email-blocks.ts): a plain
 * email stays plain; an automatic one gets real buttons and its small print; a layout adds the colour band, the logo
 * on the left or in the centre and the footer; a campaign in blocks draws its pictures, buttons, lines and spaces where
 * they were put; and the blocks' plain words are what a mail app that shows text only shows. A block's own look (words'
 * size, colour and font, a button's colour, bands of colour, columns) is drawn only where it's set.
 */
import { describe, expect, it } from 'vitest';
import {
  EmailBlocks,
  emailBlockPictures,
  emailBlocksFromText,
  emailBlocksOf,
  emailBlocksText,
  emailButtonOf,
  emailHtml,
  fillEmailBlocks,
  socialKindOf,
  socialUrlOf,
  type EmailBlock,
  type EmailBrand,
} from '../src/index';

const WS = '11111111-2222-4333-8444-555555555555';
const PIC = `${WS}/99999999-8888-4777-8666-555555555555.webp`;

const brand = (over: Partial<EmailBrand> = {}): EmailBrand => ({
  name: 'Lone Star HVAC',
  look: {
    logo: { url: 'https://s.example/logo.png', width: 800, height: 200 },
    color: '#c2410c',
    corners: 'round',
  },
  ...over,
});

const booking = [
  'Hi Sam,',
  'You’re booked for Tuesday at 10:00 AM.',
  'Change or cancel: https://app.example/b/1\nAdd it to your calendar: https://app.example/b/1/ics',
].join('\n\n');

describe('a plain email', () => {
  it('stays paragraphs and links: no buttons, and "--" is just words', () => {
    const html = emailHtml(`${booking}\n\n--\nUnsubscribe: https://x.example/u`);
    expect(html).not.toContain('<table');
    expect(html).toContain(
      '<a href="https://app.example/b/1" style="color:#2f5bd3">https://app.example/b/1</a>',
    );
    expect(html).toContain('--<br>Unsubscribe:');
  });
});

describe('an automatic email', () => {
  it('draws a line that is only words and an address as a button, the first filled and the rest outlined', () => {
    const html = emailHtml(booking, brand());
    expect(html).toMatch(
      /bgcolor="#c2410c"><a href="https:\/\/app\.example\/b\/1" [^>]*color:#ffffff[^>]*>Change or cancel<\/a>/,
    );
    expect(html).toMatch(/border:2px solid #c2410c"><a href="https:\/\/app\.example\/b\/1\/ics"/);
    expect(html).toContain('border-radius:22px');
    expect(html).not.toContain('Change or cancel:');
    // As before: the logo on the left at the top, no card.
    expect(html).toContain('<div style="margin:0 0 20px"><img src="https://s.example/logo.png"');
  });

  it('keeps a line with more than an address, or too many words, as words', () => {
    expect(emailButtonOf('Pay here: https://a.example/p')).toEqual({
      label: 'Pay here',
      url: 'https://a.example/p',
    });
    expect(emailButtonOf('Pay here: https://a.example/p today')).toBeNull();
    expect(emailButtonOf('https://a.example/p')).toBeNull();
    expect(emailButtonOf(`${'a'.repeat(41)}: https://a.example/p`)).toBeNull();
    expect(emailButtonOf(': https://a.example/p')).toBeNull();
  });

  it('puts what follows "--" in small grey print, its links as links', () => {
    const html = emailHtml(`${booking}\n\n--\nUnsubscribe: https://x.example/u`, brand());
    expect(html).toContain('font-size:12px');
    expect(html).toMatch(/Unsubscribe: <a href="https:\/\/x\.example\/u"/);
    expect(html.match(/<table/g)?.length).toBe(4);
  });

  it('escapes what it was given', () => {
    const html = emailHtml('Hi <b>Sam</b> & co\n\nGo "now": https://a.example/?a=1&b=2', {
      ...brand(),
      name: 'Bee & "Co"',
    });
    expect(html).toContain('Hi &lt;b&gt;Sam&lt;/b&gt; &amp; co');
    expect(html).toContain('href="https://a.example/?a=1&amp;b=2"');
    expect(html).toContain('>Go &quot;now&quot;</a>');
    expect(html).toContain('alt="Bee &amp; &quot;Co&quot;"');
  });
});

describe('the layout', () => {
  const contact = {
    address: ['12 Main St', 'Austin, TX 78701'],
    phone: '(512) 555-0134',
    website: 'https://www.lonestarhvac.com/',
    socials: [
      { kind: 'facebook' as const, url: 'https://facebook.com/lonestar' },
      { kind: 'instagram' as const, url: 'https://instagram.com/lonestar' },
    ],
  };

  it('draws a card with the band, the logo in the centre and the footer', () => {
    const html = emailHtml(
      `${booking}\n\n--\nWhy you get this.\nUnsubscribe: https://x.example/u\n\nLone Star HVAC\n12 Main St\nAustin, TX 78701`,
      brand({ layout: { band: true, logo: 'center', footer: true }, contact }),
    );
    expect(html).toContain('max-width:600px');
    expect(html).toContain('bgcolor="#c2410c">&nbsp;</td>');
    expect(html).toMatch(/<td align="center" style="padding:24px 28px 0"><img /);
    expect(html).toContain('12 Main St, Austin, TX 78701');
    expect(html).toContain('(512) 555-0134');
    expect(html).toContain('>lonestarhvac.com</a>');
    expect(html).toContain('>Facebook</a>');
    expect(html).toContain('>Instagram</a>');
    expect(html).toContain('border-radius:16px');
    // The small print isn't said twice: its name and address lines are left to the footer.
    expect(html.match(/12 Main St/g)?.length).toBe(1);
    expect(html).toContain('Why you get this.');
  });

  it('leaves out the band and the footer when they are off, and writes the name where there is no logo', () => {
    const html = emailHtml(
      booking,
      brand({
        look: { logo: null, color: null, corners: null },
        layout: { band: false, logo: 'left', footer: false },
        contact,
      }),
    );
    expect(html).not.toContain('&nbsp;</td>');
    expect(html).not.toContain('(512) 555-0134');
    expect(html).toMatch(
      /<td align="left" style="padding:24px 28px 0"><div [^>]*>Lone Star HVAC<\/div>/,
    );
    // No colour: HandsFreeOS's own blue, slight corners.
    expect(html).toContain('bgcolor="#2f5bd3"');
    expect(html).toContain('border-radius:8px');
  });
});

const blocks: EmailBlock[] = [
  { id: 'b1', kind: 'words', text: 'Hi {first_name},\n\nFall tune-ups are here.', align: 'center' },
  {
    id: 'b2',
    kind: 'picture',
    picture: { path: PIC, width: 1200, height: 800 },
    size: 'medium',
    align: 'right',
    words: 'Our van',
    link: 'https://lonestarhvac.com/fall',
  },
  {
    id: 'b3',
    kind: 'button',
    label: 'Book now',
    url: 'https://lonestarhvac.com/book',
    align: 'center',
  },
  { id: 'b4', kind: 'line' },
  { id: 'b5', kind: 'space', size: 'large' },
];

describe('a campaign in blocks', () => {
  it('draws each block where it was put', () => {
    const html = emailHtml(
      `${emailBlocksText(blocks)}\n\n--\nUnsubscribe: https://x.example/u`,
      brand({ layout: { band: false, logo: 'left', footer: false } }),
      { blocks, pictureUrl: (p) => `https://s.example/pictures/${p}` },
    );
    expect(html).toContain('<p style="margin:0 0 12px;text-align:center">Hi {first_name},</p>');
    // Medium is half the words' width (544 pixels), its shape kept.
    expect(html).toMatch(
      /<div style="margin:0 0 16px;text-align:right"><a href="https:\/\/lonestarhvac\.com\/fall"[^>]*><img src="https:\/\/s\.example\/pictures\/[^"]+" alt="Our van" width="272" height="181"/,
    );
    expect(html).toContain('>Our van</div>');
    expect(html).toMatch(/<td align="center"><table [^>]*align="center"[^>]*>.*>Book now<\/a>/);
    expect(html).toContain('<hr style=');
    expect(html).toContain('height:40px');
    expect(html).toMatch(/Unsubscribe: <a href="https:\/\/x\.example\/u"/);
  });

  it('never draws a picture wider than it is', () => {
    const small: EmailBlock[] = [
      {
        ...(blocks[1] as Extract<EmailBlock, { kind: 'picture' }>),
        size: 'full',
        picture: { path: PIC, width: 300, height: 100 },
      },
    ];
    const html = emailHtml('x', brand(), { blocks: small, pictureUrl: (p) => p });
    expect(html).toContain('width="300" height="100"');
  });

  it('gives plain words a mail app shows, with a button as its words and address', () => {
    expect(emailBlocksText(blocks)).toBe(
      'Hi {first_name},\n\nFall tune-ups are here.\n\nOur van\nhttps://lonestarhvac.com/fall\n\nBook now: https://lonestarhvac.com/book\n\n———',
    );
  });

  it('fills the first name into the words, the button and the line under a picture', () => {
    const filled = fillEmailBlocks(
      [
        ...blocks,
        {
          id: 'b6',
          kind: 'button',
          label: 'Yes {first_name}',
          url: 'https://a.example',
          align: 'left',
        },
      ],
      (t) => t.replaceAll('{first_name}', 'Sam'),
    );
    expect(filled[0]).toMatchObject({ text: 'Hi Sam,\n\nFall tune-ups are here.' });
    expect(filled[5]).toMatchObject({ label: 'Yes Sam' });
  });

  it('makes plain words into blocks, a line that is a button becoming one', () => {
    expect(emailBlocksFromText(booking)).toEqual([
      {
        id: 'b1',
        kind: 'words',
        text: 'Hi Sam,\n\nYou’re booked for Tuesday at 10:00 AM.',
        align: 'left',
      },
      {
        id: 'b2',
        kind: 'button',
        label: 'Change or cancel',
        url: 'https://app.example/b/1',
        align: 'left',
      },
      {
        id: 'b3',
        kind: 'button',
        label: 'Add it to your calendar',
        url: 'https://app.example/b/1/ics',
        align: 'left',
      },
    ]);
  });

  it('refuses an email of only pictures, an unsafe address, and reads kept blocks forgivingly', () => {
    expect(EmailBlocks.safeParse([blocks[1]]).success).toBe(false);
    expect(
      EmailBlocks.safeParse([{ id: 'b1', kind: 'button', label: 'Go', url: 'javascript:alert(1)' }])
        .success,
    ).toBe(false);
    expect(EmailBlocks.safeParse(blocks).success).toBe(true);
    expect(emailBlocksOf([blocks[0], { kind: 'nope' }, 'x'])).toEqual([blocks[0]]);
    expect(emailBlocksOf('x')).toBeNull();
    expect(emailBlocksOf([])).toBeNull();
  });
});

describe('a block’s own look', () => {
  const layout = brand({ layout: { band: false, logo: 'left', footer: false } });
  const draw = (b: EmailBlock[], to: EmailBrand = layout) =>
    emailHtml(emailBlocksText(b), to, { blocks: b, pictureUrl: (p) => `https://s.example/${p}` });

  it('draws words in their size, boldness, colour and font, and asks for the font in the head', () => {
    const html = draw([
      {
        id: 'b1',
        kind: 'words',
        text: 'Spring tune-ups',
        align: 'center',
        size: 32,
        bold: true,
        color: '#0e7490',
        font: 'Playfair Display',
      },
      { id: 'b2', kind: 'words', text: 'Plain as ever.', align: 'left' },
    ]);
    expect(html).toContain(
      "<p style=\"margin:0 0 14px;font-size:32px;line-height:1.25;font-weight:700;color:#0e7490;font-family:'Playfair Display', Georgia, 'Times New Roman', serif;text-align:center\">Spring tune-ups</p>",
    );
    expect(html).toContain(
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair+Display',
    );
    // Words without a look of their own are exactly as before.
    expect(html).toContain('<p style="margin:0 0 12px">Plain as ever.</p>');
  });

  it('keeps a button’s own colour, its words white unless white won’t read on it', () => {
    const html = draw([
      { id: 'b1', kind: 'words', text: 'Hi', align: 'left' },
      {
        id: 'b2',
        kind: 'button',
        label: 'Book',
        url: 'https://a.example',
        align: 'left',
        color: '#fde047',
      },
      {
        id: 'b3',
        kind: 'button',
        label: 'Call',
        url: 'tel:+15125550134',
        align: 'left',
        look: 'filled',
      },
      {
        id: 'b4',
        kind: 'button',
        label: 'Book now',
        url: 'https://a.example/book',
        align: 'left',
        color: '#e2572b',
        look: 'filled',
      },
    ]);
    // Near-black words on a pale button; white on one white reads on, as a designed orange button has.
    expect(html).toMatch(/background:#fde047" bgcolor="#fde047">.*color:#191d25[^>]*>Book</);
    expect(html).toMatch(/bgcolor="#e2572b"><a [^>]*color:#ffffff[^>]*>Book now</);
    // Its own look beats the rule that only the first button is filled.
    expect(html).toMatch(/bgcolor="#[0-9a-f]{6}"><a [^>]*color:#ffffff[^>]*>Call</);
  });

  it('draws blocks with the same band of colour in one band across the card, white words on a dark one', () => {
    const html = draw([
      { id: 'b1', kind: 'words', text: 'Big news', align: 'left', background: '#0f172a' },
      {
        id: 'b2',
        kind: 'button',
        label: 'See it',
        url: 'https://a.example',
        align: 'left',
        background: '#0f172a',
      },
      { id: 'b3', kind: 'words', text: 'After the band.', align: 'left' },
    ]);
    expect(html.match(/bgcolor="#0f172a"/g)).toHaveLength(1);
    expect(html).toMatch(
      /<td bgcolor="#0f172a" style="padding:24px 28px 10px;background:#0f172a;[^"]*color:#ffffff"><p [^>]*color:#ffffff[^>]*>Big news<\/p>/,
    );
    expect(html).toContain('<p style="margin:0 0 12px">After the band.</p>');
    // Without a layout, a band is a table of its own.
    expect(
      draw(
        [{ id: 'b1', kind: 'words', text: 'Hi', align: 'left', background: '#fef3c7' }],
        brand(),
      ),
    ).toMatch(
      /<td bgcolor="#fef3c7" style="padding:20px 16px 8px;background:#fef3c7;color:#191d25">/,
    );
  });

  it('draws columns side by side that wrap on a phone, each picture sized to its column', () => {
    const cols: EmailBlock[] = [
      {
        id: 'b1',
        kind: 'columns',
        cells: [
          {
            blocks: [
              {
                id: 'c1',
                kind: 'picture',
                picture: { path: PIC, width: 1200, height: 800 },
                size: 'full',
                align: 'center',
                words: '',
                link: '',
              },
            ],
          },
          {
            blocks: [
              { id: 'c2', kind: 'words', text: 'Hi {first_name}', align: 'left', bold: true },
              { id: 'c3', kind: 'button', label: 'Book', url: 'https://a.example', align: 'left' },
            ],
          },
        ],
      },
    ];
    const html = draw(cols);
    expect(html.match(/class="hfos-col"/g)).toHaveLength(2);
    // 544 across: two columns of 272, each 256 inside.
    expect(html).toContain('max-width:272px');
    expect(html).toContain('width="256" height="171"');
    expect(html).toContain('<!--[if mso]><td width="272" valign="top"><![endif]-->');
    expect(html).toContain('@media (max-width:480px){.hfos-col{max-width:100%!important}}');
    expect(emailBlocksText(cols)).toBe('Hi {first_name}\n\nBook: https://a.example');
    expect(emailBlockPictures(cols)).toEqual([
      {
        path: 'blocks.0.cells.0.blocks.0.picture',
        picture: { path: PIC, width: 1200, height: 800 },
      },
    ]);
    const filled = fillEmailBlocks(cols, (t) => t.replaceAll('{first_name}', 'Sam'));
    expect(filled[0]).toMatchObject({ cells: [{}, { blocks: [{ text: 'Hi Sam' }, {}] }] });
    expect(EmailBlocks.safeParse(cols).success).toBe(true);
    // Columns of only pictures are still an email of only pictures.
    expect(
      EmailBlocks.safeParse([
        {
          ...cols[0]!,
          cells: [
            (cols[0] as Extract<EmailBlock, { kind: 'columns' }>).cells[0],
            (cols[0] as Extract<EmailBlock, { kind: 'columns' }>).cells[0],
          ],
        },
      ]).success,
    ).toBe(false);
  });

  it('draws a space and a picture at their own sizes, and a line in its colour', () => {
    const html = draw([
      { id: 'b1', kind: 'words', text: 'Hi', align: 'left' },
      { id: 'b2', kind: 'space', size: 'medium', height: 56 },
      {
        id: 'b3',
        kind: 'picture',
        picture: { path: PIC, width: 1200, height: 600 },
        size: 'full',
        width: 140,
        align: 'left',
        words: '',
        alt: 'Free drain check',
        link: '',
      },
      { id: 'b4', kind: 'line', color: '#c2410c' },
    ]);
    expect(html).toContain('height:56px');
    expect(html).toContain('width="140" height="70"');
    // Words read out for it, never shown again under it.
    expect(html).toContain('alt="Free drain check"');
    expect(html.match(/Free drain check/g)).toHaveLength(1);
    expect(html).toContain('border-top:1px solid #c2410c');
  });
});

describe('social links', () => {
  it('are kept as https web addresses, named for their site', () => {
    expect(socialUrlOf('facebook.com/acme')).toBe('https://facebook.com/acme');
    expect(socialUrlOf('http://www.instagram.com/acme/')).toBe('https://www.instagram.com/acme/');
    expect(socialUrlOf('not a link')).toBeNull();
    expect(socialUrlOf('javascript:alert(1)')).toBeNull();
    expect(socialUrlOf('https://user:pw@facebook.com/x')).toBeNull();
    expect(socialUrlOf('localhost/x')).toBeNull();
    expect(socialKindOf('https://m.facebook.com/acme')).toBe('facebook');
    expect(socialKindOf('https://twitter.com/acme')).toBe('x');
    expect(socialKindOf('https://www.yelp.ca/biz/acme')).toBe('yelp');
    expect(socialKindOf('https://acme.com')).toBe('other');
    expect(socialKindOf('https://notfacebook.com/acme')).toBe('other');
  });
});
