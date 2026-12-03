/**
 * The ready-made things to print (docs/designstudio.md, "Ready-made templates"): business cards, postcards, a poster
 * and yard signs, drawn from scratch. Every word is a place to start, and the business types over it.
 *
 * A card is small, so its words are: nothing on one is under 6 points. A sign is read from the road, so its phone
 * number is the biggest thing on it.
 */
import type { StarterDef } from './def';
import { pill } from './parts';
import {
  BODY,
  BRAND,
  BRAND_TEXT,
  GREY,
  INK,
  ON_BRAND,
  SOFT,
  WHITE,
} from './sketch';

export const PRINT: readonly StarterDef[] = [
  // ---------------------------------------------------------------------------------------------- business cards
  {
    key: 'card-clean',
    name: 'Clean card',
    kind: 'card',
    sizeKey: 'card',
    draw(s, _w, d) {
      const { W, H, m } = s;
      s.box(0, H - s.z(36), W, s.z(36), BRAND);
      s.logo({ x: m, y: m, w: W * 0.56, h: s.z(190) }, { name: s.z(74) });
      s.words(m, H * 0.52, W * 0.46, 'Your name', { size: s.z(86), weight: 700, lh: 1.15 });
      s.words(m, H * 0.52 + s.z(104), W * 0.46, 'Your title', {
        size: s.z(50),
        weight: 500,
        color: GREY,
      });
      s.words(W * 0.46, H * 0.52 + s.z(8), W * 0.54 - m, d.phone, {
        size: s.z(62),
        weight: 700,
        color: BRAND_TEXT,
        align: 'right',
        lines: 1,
        least: 0.6,
      });
      s.words(W * 0.46, H * 0.52 + s.z(92), W * 0.54 - m, `${d.website}\n${d.address}`, {
        size: s.z(42),
        color: BODY,
        align: 'right',
        lh: 1.42,
        lines: 3,
        least: 0.8,
      });
    },
  },
  {
    key: 'card-bold',
    name: 'Bold card',
    kind: 'card',
    sizeKey: 'card',
    draw(s, w, d) {
      const { W, H, m } = s;
      const foot = H * 0.21;
      s.circle(W * 0.62, -H * 0.5, H * 1.2, ON_BRAND, { opacity: 0.08 });
      s.logo(
        { x: m * 2, y: H * 0.13, w: W - 4 * m, h: H * 0.34 },
        { align: 'center', plate: true, ink: ON_BRAND, name: s.z(96), lines: 2 },
      );
      s.words(m, H * 0.56, W - 2 * m, w.tagline, {
        size: s.z(58),
        weight: 600,
        color: ON_BRAND,
        align: 'center',
        lines: 1,
        least: 0.6,
      });
      s.box(0, H - foot, W, foot, WHITE);
      s.words(m, H - foot + (foot - s.z(48) * 1.2) / 2, W - 2 * m, `${d.phone}  ·  ${d.website}`, {
        size: s.z(48),
        weight: 700,
        align: 'center',
        lines: 1,
        least: 0.6,
      });
      return BRAND;
    },
  },
  {
    key: 'card-split',
    name: 'Split card',
    kind: 'card',
    sizeKey: 'card',
    draw(s, _w, d) {
      const { W, H, m } = s;
      const left = W * 0.38;
      s.box(0, 0, left, H, BRAND);
      s.logo(
        { x: m * 0.8, y: H * 0.22, w: left - m * 1.6, h: H * 0.56 },
        { align: 'center', plate: true, ink: ON_BRAND, name: s.z(70), lines: 3 },
      );
      const x = left + m * 1.2;
      const wide = W - x - m;
      s.words(x, H * 0.15, wide, 'Your name', { size: s.z(88), weight: 700, lh: 1.15 });
      s.words(x, H * 0.15 + s.z(108), wide, 'Your title', {
        size: s.z(50),
        weight: 600,
        color: BRAND_TEXT,
      });
      s.line(x, H * 0.5, s.z(120), BRAND, s.z(10));
      s.words(x, H * 0.58, wide, `${d.phone}\n${d.website}\n${d.address}`, {
        size: s.z(44),
        color: BODY,
        lh: 1.5,
        lines: 4,
        least: 0.8,
      });
    },
  },
  // ---------------------------------------------------------------------------------------------- postcards
  {
    key: 'postcard-miss-you',
    name: 'We miss you',
    kind: 'postcard',
    sizeKey: 'postcard',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.logo({ x: m, y: m, w: W * 0.42, h: s.z(120) });
      const left = W * 0.54;
      const y = s.words(m, H * 0.27, left, 'It’s been a while.', {
        size: s.z(118),
        weight: 700,
        lh: 1.04,
        lines: 2,
        least: 0.7,
      });
      s.words(
        m,
        y + s.z(28),
        left,
        'We’d love to see you again. Here’s a little something to welcome you back.',
        { size: s.z(42), color: BODY, lh: 1.45 },
      );
      s.words(m, H - m - s.z(98), left, d.phone, {
        size: s.z(50),
        weight: 700,
        lh: 1.1,
        lines: 1,
        least: 0.6,
      });
      s.words(m, H - m - s.z(38), left, d.website, {
        size: s.z(32),
        color: GREY,
        lines: 1,
        least: 0.6,
      });
      const cw = W * 0.33;
      const ch = H * 0.68;
      const cx = W - m - cw;
      const cy = (H - ch) / 2;
      s.box(cx, cy, cw, ch, WHITE, { radius: s.z(36) });
      s.frame(cx + s.z(16), cy + s.z(16), cw - s.z(32), ch - s.z(32), BRAND, s.z(5), {
        radius: s.z(26),
      });
      const pad = s.z(40);
      s.words(cx + pad, cy + ch * 0.14, cw - 2 * pad, 'WELCOME BACK', {
        size: s.z(28),
        weight: 600,
        color: BRAND_TEXT,
        sp: 0.14,
        align: 'center',
        lines: 1,
        least: 0.7,
      });
      const p = s.words(cx + pad, cy + ch * 0.27, cw - 2 * pad, w.special.price, {
        size: s.z(150),
        weight: 700,
        align: 'center',
        lh: 1,
        lines: 1,
        least: 0.4,
      });
      s.words(cx + pad, p + s.z(12), cw - 2 * pad, w.special.what, {
        size: s.z(40),
        weight: 600,
        align: 'center',
        lh: 1.2,
        lines: 2,
        least: 0.7,
      });
      s.words(cx + pad, cy + ch - s.z(84), cw - 2 * pad, 'Bring this card with you', {
        size: s.z(27),
        color: GREY,
        align: 'center',
        lines: 1,
        least: 0.7,
      });
      return SOFT;
    },
  },
  {
    key: 'postcard-neighbor',
    name: 'Hello, neighbor',
    kind: 'postcard',
    sizeKey: 'postcard',
    draw(s, w, d) {
      const { W, H, m } = s;
      const left = W * 0.46;
      s.box(0, 0, left, H, BRAND);
      s.circle(-left * 0.45, H * 0.45, left * 1.15, ON_BRAND, { opacity: 0.08 });
      s.words(m, H * 0.2, left - 1.6 * m, 'Hello,\nneighbor.', {
        size: s.z(150),
        weight: 700,
        color: ON_BRAND,
        lh: 1.03,
        lines: 2,
        least: 0.5,
      });
      s.words(m, H - m - s.z(96), left - 2 * m, w.tagline, {
        size: s.z(40),
        weight: 500,
        color: ON_BRAND,
        lh: 1.25,
        lines: 2,
        opacity: 0.92,
      });
      const x = left + m;
      const wide = W - x - m;
      s.logo({ x, y: m, w: wide, h: s.z(120) });
      const y = s.words(
        x,
        m + s.z(120) + s.z(46),
        wide,
        `We’re ${d.name}, and we work right here in the neighborhood.`,
        { size: s.z(47), weight: 600, lh: 1.3, lines: 4, least: 0.7 },
      );
      s.words(x, y + s.z(22), wide, `${w.special.price} ${w.special.what} for neighbors this month.`, {
        size: s.z(40),
        color: BODY,
        lh: 1.4,
      });
      s.words(x, H - m - s.z(70), wide, d.phone, {
        size: s.z(66),
        weight: 700,
        color: BRAND_TEXT,
        lh: 1.1,
        lines: 1,
        least: 0.5,
      });
    },
  },
  {
    key: 'postcard-thanks',
    name: 'Thank you card',
    kind: 'postcard',
    sizeKey: 'postcard',
    draw(s, w) {
      const { W, H, m } = s;
      s.frame(m * 0.6, m * 0.6, W - 1.2 * m, H - 1.2 * m, BRAND, s.z(8), { radius: s.z(30) });
      const y = s.words(m * 2, H * 0.17, W - 4 * m, 'Thank you', {
        size: s.z(190),
        weight: 700,
        color: BRAND_TEXT,
        align: 'center',
        lh: 1.04,
        lines: 1,
        least: 0.6,
      });
      s.line((W - s.z(110)) / 2, y + s.z(48), s.z(110), BRAND, s.z(8));
      s.words(m * 2.5, y + s.z(90), W - 5 * m, w.thanks, {
        size: s.z(46),
        color: BODY,
        align: 'center',
        lh: 1.4,
        lines: 2,
      });
      s.logo(
        { x: W * 0.25, y: H - m * 1.7 - s.z(110), w: W * 0.5, h: s.z(110) },
        { align: 'center' },
      );
    },
  },
  // ---------------------------------------------------------------------------------------------- a poster and signs
  {
    key: 'poster-event',
    name: 'Event poster',
    kind: 'sign',
    sizeKey: 'poster',
    draw(s, _w, d) {
      const { W, H, m } = s;
      const top = H * 0.56;
      s.box(0, 0, W, top, BRAND);
      s.circle(W * 0.48, -W * 0.34, W * 0.95, ON_BRAND, { opacity: 0.08 });
      s.logo({ x: m, y: m, w: W * 0.42, h: s.z(84) }, { plate: true, ink: ON_BRAND });
      const k = s.words(m, top * 0.27, W - 2 * m, 'YOU’RE INVITED', {
        size: s.z(24),
        weight: 600,
        color: ON_BRAND,
        sp: 0.18,
        opacity: 0.9,
      });
      const y = s.words(m, k + s.z(18), W - 2 * m, 'Grand opening', {
        size: s.z(170),
        weight: 700,
        color: ON_BRAND,
        lh: 1.03,
        lines: 2,
        least: 0.6,
      });
      s.words(m, y + s.z(26), W * 0.78, 'Come see what’s new. Food, music and prizes, on us.', {
        size: s.z(34),
        color: ON_BRAND,
        lh: 1.4,
        opacity: 0.94,
        lines: 2,
      });
      s.line(m, top + s.z(84), s.z(110), BRAND, s.z(8));
      let at = top + s.z(140);
      for (const [label, value] of [
        ['When', 'Saturday, June 14, 11 to 3'],
        ['Where', d.address],
        ['Cost', 'Free. Everyone’s welcome.'],
      ] as const) {
        s.words(m, at + s.z(14), W * 0.2, label.toUpperCase(), {
          size: s.z(22),
          weight: 600,
          color: GREY,
          sp: 0.16,
        });
        const end = s.words(m + W * 0.2, at, W * 0.8 - 2 * m, value, {
          size: s.z(42),
          weight: 700,
          lh: 1.25,
          lines: 2,
          least: 0.7,
        });
        at = end + s.z(34);
      }
      const fh = H * 0.1;
      s.box(0, H - fh, W, fh, INK);
      s.words(m, H - fh + (fh - s.z(36) * 1.2) / 2, W - 2 * m, `Questions? Call ${d.phone}`, {
        size: s.z(36),
        weight: 600,
        color: WHITE,
        align: 'center',
        lines: 1,
        least: 0.6,
      });
    },
  },
  {
    key: 'sign-job-site',
    name: 'Job site sign',
    kind: 'sign',
    sizeKey: 'sign',
    lines: ['Home services & trades'],
    draw(s, _w, d) {
      const { W, H, m } = s;
      const head = H * 0.2;
      s.box(0, 0, W, head, BRAND);
      const kicker = { size: s.z(56), weight: 700, color: ON_BRAND, sp: 0.12, align: 'center' } as const;
      const said = 'ANOTHER JOB DONE RIGHT BY';
      s.words(m, (head - s.tall(W - 2 * m, said, kicker)) / 2, W - 2 * m, said, kicker);
      s.logo(
        { x: m, y: head + H * 0.06, w: W - 2 * m, h: H * 0.27 },
        { align: 'center', name: s.z(140) },
      );
      s.words(m, H * 0.585, W - 2 * m, d.phone, {
        size: s.z(230),
        weight: 700,
        align: 'center',
        lh: 1,
        lines: 1,
        least: 0.4,
      });
      const fh = H * 0.13;
      s.box(0, H - fh, W, fh, INK);
      const foot = { size: s.z(46), weight: 600, color: WHITE, align: 'center', lines: 1, least: 0.5 } as const;
      const where = d.license ? `${d.website}  ·  License ${d.license}` : d.website;
      s.words(m, H - fh + (fh - s.tall(W - 2 * m, where, foot)) / 2, W - 2 * m, where, foot);
    },
  },
  {
    key: 'sign-bold',
    name: 'Bold yard sign',
    kind: 'sign',
    sizeKey: 'sign',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.circle(-H * 0.3, -H * 0.3, H * 0.9, ON_BRAND, { opacity: 0.07 });
      const head = {
        size: s.z(196),
        weight: 700,
        color: ON_BRAND,
        align: 'center',
        lh: 1.03,
        lines: 2,
        least: 0.5,
      } as const;
      const room = H * 0.54;
      s.words(
        m,
        m * 0.6 + Math.max(0, (room - m * 0.6 - s.tall(W - 2 * m, w.announce.headline, head)) / 2),
        W - 2 * m,
        w.announce.headline,
        head,
      );
      pill(s, m, H * 0.56, W - 2 * m, H * 0.23, d.phone, {
        fill: WHITE,
        color: INK,
        size: s.z(200),
      });
      s.logo(
        { x: m, y: H * 0.825, w: W - 2 * m, h: H * 0.12 },
        { align: 'center', plate: true, ink: ON_BRAND, name: s.z(80) },
      );
      return BRAND;
    },
  },
];
