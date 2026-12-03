/**
 * The ready-made flyers (docs/designstudio.md, "Ready-made templates"): a letter page each, drawn from scratch.
 * Every word is a place to start, and the business types over it.
 */
import type { StarterDef } from './def';
import { boxes, dotted, numbered } from './parts';
import {
  BODY,
  BRAND,
  BRAND_TEXT,
  GREY,
  HAIRLINE,
  INK,
  MIST,
  ON_BRAND,
  SOFT,
  WHITE,
} from './sketch';

export const FLYERS: readonly StarterDef[] = [
  {
    key: 'flyer-special',
    name: 'Seasonal special',
    kind: 'flyer',
    sizeKey: 'flyer',
    draw(s, w, d) {
      const { W, H, m } = s;
      const top = H * 0.6;
      s.box(0, 0, W, top, BRAND);
      s.circle(W * 0.5, -W * 0.3, W * 0.85, ON_BRAND, { opacity: 0.08 });
      s.logo({ x: m, y: m * 0.85, w: W * 0.44, h: s.z(72) }, { plate: true, ink: ON_BRAND });
      let y = m * 0.85 + s.z(72) + s.z(70);
      y = s.words(m, y, W * 0.7, w.special.kicker.toUpperCase(), {
        size: s.z(21),
        weight: 600,
        color: ON_BRAND,
        sp: 0.14,
        opacity: 0.9,
      });
      const across = s.z(290);
      const bx = W - m * 0.75 - across;
      const by = top - across - m * 0.6;
      s.words(m, y + s.z(16), bx - m - s.z(24), w.special.headline, {
        size: s.z(88),
        weight: 700,
        color: ON_BRAND,
        lh: 1.06,
        lines: 4,
        least: 0.6,
      });
      s.circle(bx, by, across, WHITE);
      s.words(bx + across * 0.12, by + across * 0.2, across * 0.76, w.special.what.toUpperCase(), {
        size: s.z(16),
        weight: 600,
        color: GREY,
        align: 'center',
        sp: 0.08,
        lines: 1,
        least: 0.55,
      });
      s.words(bx + across * 0.07, by + across * 0.33, across * 0.86, w.special.price, {
        size: s.z(92),
        weight: 700,
        color: BRAND_TEXT,
        align: 'center',
        lh: 1,
        lines: 1,
        least: 0.4,
      });
      s.words(bx, by + across * 0.69, across, 'this month only', {
        size: s.z(17),
        color: GREY,
        align: 'center',
      });
      dotted(s, m, top + s.z(64), W - 2 * m, w.special.points, {
        size: s.z(27),
        color: INK,
        weight: 500,
        gap: 0.75,
      });
      const fh = H * 0.15;
      s.box(0, H - fh, W, fh, INK);
      s.words(m, H - fh + fh * 0.17, W - 2 * m, 'CALL OR TEXT', {
        size: s.z(15),
        weight: 600,
        color: MIST,
        sp: 0.16,
        align: 'center',
      });
      s.words(m, H - fh + fh * 0.33, W - 2 * m, d.phone, {
        size: s.z(50),
        weight: 700,
        color: WHITE,
        align: 'center',
        lh: 1.1,
        lines: 1,
        least: 0.5,
      });
      s.words(m, H - fh + fh * 0.74, W - 2 * m, `${d.website}  ·  ${d.address}`, {
        size: s.z(16),
        color: MIST,
        align: 'center',
        lines: 1,
        least: 0.6,
      });
    },
  },
  {
    key: 'flyer-new-service',
    name: 'New service',
    kind: 'flyer',
    sizeKey: 'flyer',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.box(0, 0, W, s.z(14), BRAND);
      s.logo({ x: m, y: m * 0.95, w: W * 0.46, h: s.z(72) });
      let y = m * 0.95 + s.z(72) + s.z(86);
      y = s.words(m, y, W - 2 * m, w.service.kicker.toUpperCase(), {
        size: s.z(20),
        weight: 600,
        color: BRAND_TEXT,
        sp: 0.14,
      });
      y = s.words(m, y + s.z(18), W - 2 * m, w.service.headline, {
        size: s.z(88),
        weight: 700,
        lh: 1.06,
        lines: 3,
        least: 0.65,
      });
      y = s.words(m, y + s.z(28), W * 0.8, w.service.body, {
        size: s.z(28),
        color: BODY,
        lh: 1.45,
      });
      s.line(m, y + s.z(46), s.z(96), BRAND, s.z(6));
      dotted(s, m, y + s.z(92), W - 2 * m, w.service.points, {
        size: s.z(29),
        color: INK,
        weight: 500,
        gap: 0.8,
      });
      const fh = H * 0.13;
      s.box(0, H - fh, W, fh, SOFT);
      s.words(m, H - fh + (fh - s.z(44) * 1.1) / 2, W * 0.5, d.phone, {
        size: s.z(44),
        weight: 700,
        color: BRAND_TEXT,
        lh: 1.1,
        lines: 1,
        least: 0.5,
      });
      s.words(W * 0.52, H - fh + fh * 0.27, W * 0.48 - m, `${d.website}\n${d.address}`, {
        size: s.z(16.5),
        color: BODY,
        align: 'right',
        lh: 1.5,
        lines: 2,
        least: 0.7,
      });
    },
  },
  {
    key: 'flyer-hiring',
    name: 'Now hiring',
    kind: 'flyer',
    sizeKey: 'flyer',
    draw(s, w, d) {
      const { W, H, m } = s;
      const top = H * 0.5;
      s.box(0, 0, W, top, INK);
      s.circle(W * 0.64, -W * 0.36, W * 0.6, BRAND);
      s.logo({ x: m, y: m * 0.9, w: W * 0.44, h: s.z(70) }, { plate: true, ink: WHITE });
      const y = s.words(m, top * 0.46, W - 2 * m, 'We’re hiring.', {
        size: s.z(124),
        weight: 700,
        color: WHITE,
        lh: 1,
        lines: 1,
        least: 0.7,
      });
      s.words(m, y + s.z(26), W * 0.8, w.hiring.roles, {
        size: s.z(28),
        weight: 500,
        color: SOFT,
        lh: 1.3,
        lines: 2,
      });
      const end = s.words(m, top + s.z(58), W - 2 * m, 'WHAT YOU GET', {
        size: s.z(17),
        weight: 600,
        color: GREY,
        sp: 0.16,
      });
      dotted(s, m, end + s.z(30), W - 2 * m, w.hiring.perks, {
        size: s.z(32),
        color: INK,
        weight: 500,
        gap: 0.8,
      });
      const fh = H * 0.13;
      s.box(0, H - fh, W, fh, BRAND);
      s.words(m, H - fh + (fh - s.z(40) * 1.15) / 2, W - 2 * m, `Apply today:  ${d.phone}`, {
        size: s.z(40),
        weight: 700,
        color: ON_BRAND,
        align: 'center',
        lh: 1.15,
        lines: 1,
        least: 0.5,
      });
    },
  },
  {
    key: 'flyer-referral',
    name: 'Refer a friend',
    kind: 'flyer',
    sizeKey: 'flyer',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.logo({ x: m, y: m * 0.9, w: W - 2 * m, h: s.z(70) }, { align: 'center' });
      const cy = m * 0.9 + s.z(70) + s.z(54);
      const ch = H * 0.38;
      s.box(m, cy, W - 2 * m, ch, WHITE, { radius: s.z(30) });
      s.words(m, cy + ch * 0.13, W - 2 * m, 'REFER A FRIEND', {
        size: s.z(19),
        weight: 600,
        color: GREY,
        sp: 0.18,
        align: 'center',
      });
      s.words(m + s.z(30), cy + ch * 0.25, W - 2 * m - s.z(60), 'Give $25.\nGet $25.', {
        size: s.z(104),
        weight: 700,
        color: BRAND_TEXT,
        align: 'center',
        lh: 1.04,
      });
      s.words(
        m + s.z(60),
        cy + ch * 0.8,
        W - 2 * m - s.z(120),
        'Your friend saves, and so do you.',
        { size: s.z(23), color: BODY, align: 'center' },
      );
      const y = s.words(m, cy + ch + s.z(64), W - 2 * m, 'How it works', {
        size: s.z(40),
        weight: 700,
      });
      numbered(
        s,
        m,
        y + s.z(28),
        W - 2 * m,
        [
          'Tell a friend or neighbor about us',
          `They mention your name at their first ${w.visit}`,
          `You each get $25 off your next ${w.visit}`,
        ],
        { size: s.z(27), gap: 0.85 },
      );
      s.words(m, H - m - s.z(52), W - 2 * m, `${d.phone}  ·  ${d.website}`, {
        size: s.z(26),
        weight: 600,
        color: INK,
        align: 'center',
        lines: 1,
        least: 0.6,
      });
      s.words(m, H - m - s.z(16), W - 2 * m, d.name, {
        size: s.z(16),
        color: GREY,
        align: 'center',
        lines: 1,
      });
      return SOFT;
    },
  },
  {
    key: 'flyer-prices',
    name: 'Price list',
    kind: 'flyer',
    sizeKey: 'flyer',
    draw(s, w, d) {
      const { W, H, m } = s;
      const bar = W * 0.09;
      s.box(0, 0, bar, H, BRAND);
      const x = bar + m * 0.85;
      const wide = W - x - m;
      s.logo({ x, y: m * 0.9, w: wide * 0.6, h: s.z(66) });
      let y = m * 0.9 + s.z(66) + s.z(64);
      y = s.words(x, y, wide, 'Our prices', { size: s.z(84), weight: 700, lh: 1.05 });
      y = s.words(x, y + s.z(14), wide, 'Clear and up front, so there are no surprises.', {
        size: s.z(23),
        color: BODY,
        lh: 1.4,
      });
      y += s.z(44);
      const row = s.z(104);
      for (const [name, price] of w.prices) {
        s.line(x, y, wide, HAIRLINE, s.z(2));
        s.words(x, y + (row - s.z(30) * 1.2) / 2, wide * 0.66, name, {
          size: s.z(30),
          weight: 500,
          lines: 1,
          least: 0.7,
        });
        s.words(x + wide * 0.62, y + (row - s.z(30) * 1.2) / 2, wide * 0.38, price, {
          size: s.z(30),
          weight: 700,
          color: BRAND_TEXT,
          align: 'right',
          lines: 1,
          least: 0.6,
        });
        y += row;
      }
      s.line(x, y, wide, HAIRLINE, s.z(2));
      s.words(x, H - m - s.z(74), wide, 'Book yours', {
        size: s.z(17),
        weight: 600,
        color: GREY,
        sp: 0.14,
      });
      s.words(x, H - m - s.z(46), wide, `${d.phone}  ·  ${d.website}`, {
        size: s.z(30),
        weight: 700,
        lines: 1,
        least: 0.55,
      });
    },
  },
  {
    key: 'flyer-event',
    name: 'Event',
    kind: 'flyer',
    sizeKey: 'flyer',
    draw(s, _w, d) {
      const { W, H, m } = s;
      const tile = s.z(224);
      s.box(m, m, tile, tile, BRAND, { radius: s.z(26) });
      s.words(m, m + tile * 0.14, tile, 'SAT', {
        size: s.z(26),
        weight: 600,
        color: ON_BRAND,
        align: 'center',
        sp: 0.16,
      });
      s.words(m, m + tile * 0.27, tile, '14', {
        size: s.z(96),
        weight: 700,
        color: ON_BRAND,
        align: 'center',
        lh: 1,
      });
      s.words(m, m + tile * 0.77, tile, 'JUNE', {
        size: s.z(24),
        weight: 600,
        color: ON_BRAND,
        align: 'center',
        sp: 0.16,
      });
      s.logo({ x: W * 0.5, y: m, w: W * 0.5 - m, h: s.z(70) }, { align: 'right' });
      let y = m + tile + s.z(70);
      y = s.words(m, y, W - 2 * m, 'YOU’RE INVITED', {
        size: s.z(20),
        weight: 600,
        color: BRAND_TEXT,
        sp: 0.16,
      });
      y = s.words(m, y + s.z(16), W - 2 * m, 'Customer appreciation day', {
        size: s.z(96),
        weight: 700,
        lh: 1.04,
        lines: 3,
      });
      y = s.words(
        m,
        y + s.z(28),
        W * 0.8,
        'Food, music and door prizes, on us. Bring the family, and bring a neighbor.',
        { size: s.z(26), color: BODY, lh: 1.45 },
      );
      y += s.z(48);
      for (const [label, value] of [
        ['When', 'Saturday, June 14, 11 to 3'],
        ['Where', d.address],
        ['Cost', 'Free. Everyone’s welcome.'],
      ] as const) {
        s.words(m, y, W * 0.2, label.toUpperCase(), {
          size: s.z(16),
          weight: 600,
          color: GREY,
          sp: 0.14,
          lh: 1.6,
        });
        const end = s.words(m + W * 0.2, y - s.z(4), W * 0.8 - 2 * m, value, {
          size: s.z(24),
          weight: 600,
          lh: 1.3,
          lines: 2,
          least: 0.75,
        });
        y = end + s.z(22);
      }
      const fh = H * 0.11;
      s.box(0, H - fh, W, fh, INK);
      s.words(m, H - fh + (fh - s.z(28) * 1.2) / 2, W - 2 * m, `Questions? Call ${d.phone}`, {
        size: s.z(28),
        weight: 600,
        color: WHITE,
        align: 'center',
        lines: 1,
        least: 0.6,
      });
      return SOFT;
    },
  },
  {
    key: 'flyer-checklist',
    name: 'Checklist',
    kind: 'flyer',
    sizeKey: 'flyer',
    draw(s, w, d) {
      const { W, H, m } = s;
      const head = H * 0.32;
      s.box(0, 0, W, head, SOFT);
      s.logo({ x: m, y: m * 0.8, w: W * 0.44, h: s.z(62) });
      const k = s.words(m, m * 0.8 + s.z(62) + s.z(44), W - 2 * m, 'A HANDY CHECKLIST', {
        size: s.z(18),
        weight: 600,
        color: BRAND_TEXT,
        sp: 0.16,
      });
      s.words(m, k + s.z(12), W - 2 * m, w.tip.title, {
        size: s.z(76),
        weight: 700,
        lh: 1.06,
        lines: 2,
        least: 0.6,
      });
      const end = boxes(
        s,
        m,
        head + s.z(64),
        W - 2 * m,
        [...w.tip.steps, 'Write down what you tried', 'Still stuck? Call us. We’re glad to help.'],
        { size: s.z(31), gap: 1.2 },
      );
      s.line(m, Math.max(end + s.z(50), H * 0.82), W - 2 * m, HAIRLINE, s.z(2));
      s.words(m, H - m - s.z(70), W * 0.55, d.name, {
        size: s.z(22),
        weight: 700,
        lines: 1,
        least: 0.6,
      });
      s.words(m, H - m - s.z(36), W * 0.55, d.website, {
        size: s.z(18),
        color: GREY,
        lines: 1,
        least: 0.7,
      });
      s.words(W * 0.45, H - m - s.z(72), W * 0.55 - m, d.phone, {
        size: s.z(40),
        weight: 700,
        color: BRAND_TEXT,
        align: 'right',
        lines: 1,
        least: 0.5,
      });
    },
  },
  {
    key: 'flyer-announcement',
    name: 'Big announcement',
    kind: 'flyer',
    sizeKey: 'flyer',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.circle(-W * 0.3, H * 0.6, W * 0.95, ON_BRAND, { opacity: 0.08 });
      const x = m;
      const cw = W - 2 * m;
      const cy = H * 0.14;
      const ch = H * 0.72;
      s.box(x, cy, cw, ch, WHITE, { radius: s.z(34) });
      s.logo({ x: x + s.z(40), y: cy + s.z(56), w: cw - s.z(80), h: s.z(84) }, { align: 'center' });
      let y = cy + s.z(56) + s.z(84) + s.z(64);
      y = s.words(x, y, cw, 'ANNOUNCING', {
        size: s.z(20),
        weight: 600,
        color: BRAND_TEXT,
        sp: 0.2,
        align: 'center',
      });
      y = s.words(x + s.z(44), y + s.z(22), cw - s.z(88), w.announce.headline, {
        size: s.z(100),
        weight: 700,
        align: 'center',
        lh: 1.05,
        lines: 3,
        least: 0.6,
      });
      s.words(x + s.z(70), y + s.z(30), cw - s.z(140), w.announce.sub, {
        size: s.z(27),
        color: BODY,
        align: 'center',
        lh: 1.4,
      });
      const pw = cw * 0.66;
      const ph = s.z(86);
      const py = cy + ch - ph - s.z(60);
      s.box(x + (cw - pw) / 2, py, pw, ph, BRAND, { radius: ph / 2 });
      s.words(x + (cw - pw) / 2 + s.z(20), py + (ph - s.z(36) * 1.15) / 2, pw - s.z(40), d.phone, {
        size: s.z(36),
        weight: 700,
        color: ON_BRAND,
        align: 'center',
        lh: 1.15,
        lines: 1,
        least: 0.5,
      });
      s.words(m, H - m * 0.95 - s.z(8), W - 2 * m, `${d.name}  ·  ${d.website}`, {
        size: s.z(18),
        weight: 500,
        color: ON_BRAND,
        align: 'center',
        lines: 1,
        least: 0.6,
      });
      return BRAND;
    },
  },
];
