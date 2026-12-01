/**
 * The ready-made social posts (docs/designstudio.md, "Ready-made templates"): tall posts, square posts, stories and
 * wide posts, drawn from scratch. Every word is a place to start, and the business types over it.
 *
 * A story keeps its top and bottom clear, where the app it's posted in puts its own buttons.
 */
import type { StarterDef } from './def';
import { boxes, dotted, numbered, pill, stars } from './parts';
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

export const SOCIAL: readonly StarterDef[] = [
  // ---------------------------------------------------------------------------------------------- tall posts
  {
    key: 'post-tip',
    name: 'Quick tip',
    kind: 'social',
    sizeKey: 'post',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.circle(W * 0.52, -W * 0.3, W * 0.8, BRAND, { opacity: 0.12 });
      const k = s.words(m, m * 1.6, W - 2 * m, (w.trade ? `${w.trade} tip` : 'Quick tip').toUpperCase(), {
        size: s.z(30),
        weight: 700,
        color: BRAND_TEXT,
        sp: 0.16,
      });
      s.line(m, k + s.z(26), s.z(110), BRAND, s.z(8));
      const y = s.words(m, k + s.z(72), W - 2 * m, w.tip.headline, {
        size: s.z(120),
        weight: 700,
        lh: 1.04,
        lines: 4,
        least: 0.6,
      });
      s.words(m, y + s.z(40), W * 0.75, 'Save this one for later.', { size: s.z(38), color: BODY });
      const foot = H - m - s.z(96);
      s.line(m, foot - s.z(40), W - 2 * m, HAIRLINE, s.z(3));
      s.logo({ x: m, y: foot, w: W * 0.46, h: s.z(96) });
      s.words(W * 0.5, foot + (s.z(96) - s.z(32) * 1.2) / 2, W * 0.5 - m, d.website, {
        size: s.z(32),
        weight: 600,
        color: GREY,
        align: 'right',
        lines: 1,
        least: 0.5,
      });
      return SOFT;
    },
  },
  {
    key: 'post-special',
    name: 'Special offer',
    kind: 'social',
    sizeKey: 'post',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.circle(-W * 0.3, H * 0.52, W * 0.95, ON_BRAND, { opacity: 0.07 });
      s.circle(W * 0.5, -W * 0.34, W * 0.85, ON_BRAND, { opacity: 0.07 });
      s.logo({ x: m, y: m, w: W * 0.5, h: s.z(100) }, { plate: true, ink: ON_BRAND });
      const k = s.words(m, H * 0.25, W - 2 * m, w.special.kicker.toUpperCase(), {
        size: s.z(34),
        weight: 600,
        color: ON_BRAND,
        sp: 0.16,
        opacity: 0.9,
      });
      const p = s.words(m, k + s.z(20), W - 2 * m, w.special.price, {
        size: s.z(300),
        weight: 700,
        color: ON_BRAND,
        lh: 1,
        lines: 1,
        least: 0.4,
      });
      s.words(m, p + s.z(14), W - 2 * m, w.special.what, {
        size: s.z(72),
        weight: 600,
        color: ON_BRAND,
        lh: 1.12,
        lines: 2,
        least: 0.6,
      });
      pill(s, m, H - m - s.z(130), W - 2 * m, s.z(130), `Call or text ${d.phone}`, {
        fill: WHITE,
        color: BRAND_TEXT,
        size: s.z(46),
      });
      return BRAND;
    },
  },
  {
    key: 'post-review',
    name: 'Customer review',
    kind: 'social',
    sizeKey: 'post',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.box(0, 0, W, s.z(18), BRAND);
      s.words(m * 0.9, m * 0.7, s.z(360), '“', {
        size: s.z(400),
        weight: 700,
        font: 'Playfair Display',
        color: BRAND,
        lh: 1,
      });
      const st = stars(s, m, H * 0.27, W - 2 * m, { size: s.z(54) });
      const q = s.words(m, st + s.z(30), W - 2 * m, w.review.quote, {
        size: s.z(78),
        weight: 600,
        lh: 1.2,
        lines: 6,
        least: 0.6,
      });
      s.words(m, q + s.z(36), W - 2 * m, w.review.who, { size: s.z(36), weight: 600, color: GREY });
      const foot = H - m - s.z(96);
      s.line(m, foot - s.z(40), W - 2 * m, HAIRLINE, s.z(3));
      s.logo({ x: m, y: foot, w: W * 0.46, h: s.z(96) });
      s.words(W * 0.5, foot + (s.z(96) - s.z(40) * 1.2) / 2, W * 0.5 - m, d.phone, {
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
    key: 'post-booking',
    name: 'Now booking',
    kind: 'social',
    sizeKey: 'post',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.circle(W * 0.3, H * 0.68, W * 1.1, BRAND);
      s.logo({ x: m, y: m, w: W * 0.5, h: s.z(100) }, { plate: true, ink: WHITE });
      const y = s.words(m, H * 0.19, W - 2 * m, w.announce.headline, {
        size: s.z(150),
        weight: 700,
        color: WHITE,
        lh: 1.03,
        lines: 3,
        least: 0.6,
      });
      s.words(m, y + s.z(34), W * 0.8, w.announce.sub, {
        size: s.z(42),
        color: MIST,
        lh: 1.35,
        lines: 2,
        least: 0.75,
      });
      const x = W * 0.46;
      s.words(x, H - m - s.z(150), W - m - x, 'CALL OR TEXT', {
        size: s.z(26),
        weight: 600,
        color: ON_BRAND,
        sp: 0.16,
        align: 'right',
        opacity: 0.9,
      });
      s.words(x, H - m - s.z(104), W - m - x, d.phone, {
        size: s.z(58),
        weight: 700,
        color: ON_BRAND,
        align: 'right',
        lh: 1.1,
        lines: 1,
        least: 0.5,
      });
      return INK;
    },
  },
  {
    key: 'post-three-things',
    name: 'Three reasons',
    kind: 'social',
    sizeKey: 'post',
    draw(s, w, d) {
      const { W, H, m } = s;
      const head = H * 0.3;
      s.box(0, 0, W, head, BRAND);
      s.words(m, head * 0.2, W - 2 * m, d.name.toUpperCase(), {
        size: s.z(28),
        weight: 600,
        color: ON_BRAND,
        sp: 0.14,
        opacity: 0.9,
        lines: 1,
        least: 0.5,
      });
      s.words(m, head * 0.36, W - 2 * m, 'Three reasons people choose us', {
        size: s.z(92),
        weight: 700,
        color: ON_BRAND,
        lh: 1.05,
        lines: 2,
        least: 0.6,
      });
      numbered(s, m, head + s.z(76), W - 2 * m, w.service.points, { size: s.z(42), gap: 0.95 });
      s.line(m, H - m - s.z(100), W - 2 * m, HAIRLINE, s.z(3));
      s.words(m, H - m - s.z(52), W * 0.5, d.phone, {
        size: s.z(44),
        weight: 700,
        color: BRAND_TEXT,
        lines: 1,
        least: 0.5,
      });
      s.words(W * 0.5, H - m - s.z(42), W * 0.5 - m, d.website, {
        size: s.z(30),
        weight: 500,
        color: GREY,
        align: 'right',
        lines: 1,
        least: 0.5,
      });
    },
  },
  // ---------------------------------------------------------------------------------------------- square posts
  {
    key: 'square-checklist',
    name: 'Checklist post',
    kind: 'social',
    sizeKey: 'square',
    draw(s, w, d) {
      const { W, H, m } = s;
      const head = H * 0.35;
      s.box(0, 0, W, head, BRAND);
      s.words(m, m * 0.95, W - 2 * m, 'CHECKLIST', {
        size: s.z(28),
        weight: 600,
        color: ON_BRAND,
        sp: 0.18,
        opacity: 0.9,
      });
      s.words(m, m * 0.95 + s.z(52), W - 2 * m, w.tip.title, {
        size: s.z(86),
        weight: 700,
        color: ON_BRAND,
        lh: 1.05,
        lines: 2,
        least: 0.6,
      });
      boxes(s, m, head + s.z(56), W - 2 * m, w.tip.steps, { size: s.z(40), gap: 0.85 });
      const foot = H - m - s.z(80);
      s.logo({ x: m, y: foot, w: W * 0.46, h: s.z(80) });
      s.words(W * 0.5, foot + (s.z(80) - s.z(38) * 1.2) / 2, W * 0.5 - m, d.phone, {
        size: s.z(38),
        weight: 700,
        color: BRAND_TEXT,
        align: 'right',
        lines: 1,
        least: 0.5,
      });
    },
  },
  {
    key: 'square-thanks',
    name: 'Thank you',
    kind: 'social',
    sizeKey: 'square',
    draw(s, w) {
      const { W, H, m } = s;
      s.circle(-W * 0.22, -W * 0.22, W * 0.7, ON_BRAND, { opacity: 0.07 });
      s.circle(W * 0.58, H * 0.58, W * 0.72, ON_BRAND, { opacity: 0.07 });
      const y = s.words(m, H * 0.23, W - 2 * m, 'Thank you', {
        size: s.z(190),
        weight: 700,
        color: ON_BRAND,
        align: 'center',
        lh: 1.04,
        lines: 1,
        least: 0.6,
      });
      s.line((W - s.z(120)) / 2, y + s.z(34), s.z(120), ON_BRAND, s.z(8));
      s.words(m * 1.5, y + s.z(84), W - 3 * m, w.thanks, {
        size: s.z(46),
        color: ON_BRAND,
        align: 'center',
        lh: 1.35,
        lines: 3,
      });
      s.logo(
        { x: W * 0.24, y: H - m - s.z(120), w: W * 0.52, h: s.z(120) },
        { align: 'center', plate: true, ink: ON_BRAND },
      );
      return BRAND;
    },
  },
  {
    key: 'square-hours',
    name: 'Holiday hours',
    kind: 'social',
    sizeKey: 'square',
    draw(s, _w, d) {
      const { W, H, m } = s;
      const head = H * 0.3;
      s.box(0, 0, W, head, BRAND);
      const t = s.words(m, head * 0.24, W - 2 * m, 'Holiday hours', {
        size: s.z(110),
        weight: 700,
        color: ON_BRAND,
        lh: 1.05,
        lines: 1,
        least: 0.6,
      });
      s.words(m, t + s.z(14), W - 2 * m, 'So you know when to find us.', {
        size: s.z(36),
        color: ON_BRAND,
        opacity: 0.92,
      });
      let y = head + s.z(40);
      const row = s.z(124);
      for (const [day, hours] of [
        ['Monday to Friday', '8 to 5'],
        ['Saturday', '9 to 1'],
        ['Sunday', 'Closed'],
      ] as const) {
        s.words(m, y + (row - s.z(44) * 1.2) / 2, W * 0.6, day, { size: s.z(44), weight: 500 });
        s.words(W * 0.6, y + (row - s.z(44) * 1.2) / 2, W * 0.4 - m, hours, {
          size: s.z(44),
          weight: 700,
          color: BRAND_TEXT,
          align: 'right',
        });
        y += row;
        s.line(m, y, W - 2 * m, HAIRLINE, s.z(3));
      }
      const foot = H - m - s.z(80);
      s.logo({ x: m, y: foot, w: W * 0.46, h: s.z(80) });
      s.words(W * 0.5, foot + (s.z(80) - s.z(36) * 1.2) / 2, W * 0.5 - m, d.phone, {
        size: s.z(36),
        weight: 700,
        align: 'right',
        lines: 1,
        least: 0.5,
      });
    },
  },
  {
    key: 'square-review-ask',
    name: 'Ask for a review',
    kind: 'social',
    sizeKey: 'square',
    draw(s, w) {
      const { W, H, m } = s;
      s.logo({ x: m, y: m, w: W - 2 * m, h: s.z(90) }, { align: 'center' });
      const st = stars(s, m, H * 0.22, W - 2 * m, {
        size: s.z(84),
        color: BRAND_TEXT,
        align: 'center',
      });
      const y = s.words(m, st + s.z(20), W - 2 * m, `Happy with your ${w.visit}?`, {
        size: s.z(92),
        weight: 700,
        align: 'center',
        lh: 1.06,
        lines: 2,
        least: 0.6,
      });
      s.words(
        m * 1.6,
        y + s.z(28),
        W - 3.2 * m,
        'A quick review helps a small business like ours more than you know.',
        { size: s.z(40), color: BODY, align: 'center', lh: 1.4 },
      );
      pill(s, W * 0.2, H - m - s.z(120), W * 0.6, s.z(120), 'Leave us a review', {
        fill: BRAND,
        color: ON_BRAND,
        size: s.z(44),
      });
      return SOFT;
    },
  },
  {
    key: 'square-hiring',
    name: 'Hiring post',
    kind: 'social',
    sizeKey: 'square',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.circle(W * 0.58, -W * 0.3, W * 0.7, BRAND);
      s.logo({ x: m, y: m, w: W * 0.42, h: s.z(90) }, { plate: true, ink: WHITE });
      const y = s.words(m, H * 0.41, W - 2 * m, 'We’re hiring.', {
        size: s.z(150),
        weight: 700,
        color: WHITE,
        lh: 1,
        lines: 1,
        least: 0.6,
      });
      const r = s.words(m, y + s.z(30), W * 0.88, w.hiring.roles, {
        size: s.z(44),
        weight: 500,
        color: SOFT,
        lh: 1.3,
        lines: 2,
        least: 0.75,
      });
      s.words(m, r + s.z(26), W - 2 * m, w.hiring.perks.join('  ·  '), {
        size: s.z(30),
        color: MIST,
        lh: 1.4,
        lines: 1,
        least: 0.7,
      });
      pill(s, m, H - m - s.z(120), W - 2 * m, s.z(120), `Apply today: ${d.phone}`, {
        fill: BRAND,
        color: ON_BRAND,
        size: s.z(46),
      });
      return INK;
    },
  },
  {
    key: 'square-offer',
    name: 'Offer post',
    kind: 'social',
    sizeKey: 'square',
    draw(s, w, d) {
      const { W, H, m } = s;
      const across = W * 0.66;
      const cx = W - across * 0.86;
      const cy = H - across * 0.8;
      s.circle(cx, cy, across, BRAND);
      s.logo({ x: m, y: m, w: W * 0.5, h: s.z(90) });
      const k = s.words(m, m + s.z(90) + s.z(56), W - 2 * m, w.special.kicker.toUpperCase(), {
        size: s.z(30),
        weight: 600,
        color: BRAND_TEXT,
        sp: 0.16,
      });
      s.words(m, k + s.z(16), W - 2 * m, w.special.headline, {
        size: s.z(84),
        weight: 700,
        lh: 1.06,
        lines: 2,
        least: 0.6,
      });
      const p = s.words(cx + across * 0.14, cy + across * 0.26, across * 0.62, w.special.price, {
        size: s.z(170),
        weight: 700,
        color: ON_BRAND,
        align: 'center',
        lh: 1,
        lines: 1,
        least: 0.4,
      });
      s.words(cx + across * 0.14, p + s.z(12), across * 0.62, w.special.what, {
        size: s.z(44),
        weight: 600,
        color: ON_BRAND,
        align: 'center',
        lh: 1.2,
        lines: 2,
        least: 0.7,
      });
      s.words(m, H - m - s.z(104), W * 0.36, 'CALL OR TEXT', {
        size: s.z(24),
        weight: 600,
        color: GREY,
        sp: 0.14,
      });
      s.words(m, H - m - s.z(62), W * 0.38, d.phone, {
        size: s.z(50),
        weight: 700,
        lines: 1,
        least: 0.5,
      });
    },
  },
  // ---------------------------------------------------------------------------------------------- stories
  {
    key: 'story-announcement',
    name: 'Announcement story',
    kind: 'social',
    sizeKey: 'story',
    draw(s, w, d) {
      const { W, H, m } = s;
      const keep = s.z(250);
      s.circle(-W * 0.4, H * 0.02, W, ON_BRAND, { opacity: 0.07 });
      s.circle(W * 0.3, H * 0.6, W * 1.15, ON_BRAND, { opacity: 0.07 });
      s.logo(
        { x: m, y: keep, w: W - 2 * m, h: s.z(120) },
        { align: 'center', plate: true, ink: ON_BRAND },
      );
      const y = s.words(m, H * 0.33, W - 2 * m, w.announce.headline, {
        size: s.z(170),
        weight: 700,
        color: ON_BRAND,
        align: 'center',
        lh: 1.03,
        lines: 3,
        least: 0.6,
      });
      s.words(m * 1.5, y + s.z(44), W - 3 * m, w.announce.sub, {
        size: s.z(52),
        color: ON_BRAND,
        align: 'center',
        lh: 1.35,
        opacity: 0.94,
      });
      const py = H - keep - s.z(140);
      s.words(m, py - s.z(66), W - 2 * m, 'CALL OR TEXT', {
        size: s.z(28),
        weight: 600,
        color: ON_BRAND,
        sp: 0.18,
        align: 'center',
        opacity: 0.9,
      });
      pill(s, m * 1.5, py, W - 3 * m, s.z(140), d.phone, {
        fill: WHITE,
        color: BRAND_TEXT,
        size: s.z(60),
      });
      return BRAND;
    },
  },
  {
    key: 'story-special',
    name: 'Special story',
    kind: 'social',
    sizeKey: 'story',
    draw(s, w, d) {
      const { W, H, m } = s;
      const top = H * 0.54;
      s.box(0, 0, W, top, BRAND);
      s.circle(W * 0.4, -W * 0.42, W, ON_BRAND, { opacity: 0.07 });
      s.logo({ x: m, y: s.z(210), w: W * 0.5, h: s.z(100) }, { plate: true, ink: ON_BRAND });
      const k = s.words(m, s.z(210) + s.z(100) + s.z(84), W - 2 * m, w.special.kicker.toUpperCase(), {
        size: s.z(34),
        weight: 600,
        color: ON_BRAND,
        sp: 0.16,
        opacity: 0.9,
      });
      const p = s.words(m, k + s.z(18), W - 2 * m, w.special.price, {
        size: s.z(290),
        weight: 700,
        color: ON_BRAND,
        lh: 1,
        lines: 1,
        least: 0.4,
      });
      s.words(m, p + s.z(12), W - 2 * m, w.special.what, {
        size: s.z(72),
        weight: 600,
        color: ON_BRAND,
        lh: 1.12,
        lines: 2,
        least: 0.6,
      });
      dotted(s, m, top + s.z(84), W - 2 * m, w.special.points, {
        size: s.z(44),
        color: INK,
        weight: 500,
        gap: 0.75,
      });
      pill(s, m, H - s.z(200) - s.z(130), W - 2 * m, s.z(130), `Call or text ${d.phone}`, {
        fill: INK,
        color: WHITE,
        size: s.z(48),
      });
    },
  },
  {
    key: 'story-hiring',
    name: 'Hiring story',
    kind: 'social',
    sizeKey: 'story',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.circle(W * 0.5, -W * 0.25, W * 0.9, BRAND);
      s.logo({ x: m, y: s.z(230), w: W * 0.4, h: s.z(100) }, { plate: true, ink: WHITE });
      const y = s.words(m, H * 0.36, W - 2 * m, 'We’re hiring.', {
        size: s.z(170),
        weight: 700,
        color: WHITE,
        lh: 1,
        lines: 1,
        least: 0.6,
      });
      const r = s.words(m, y + s.z(30), W - 2 * m, w.hiring.roles, {
        size: s.z(52),
        weight: 500,
        color: SOFT,
        lh: 1.3,
        lines: 2,
        least: 0.75,
      });
      const k = s.words(m, r + s.z(80), W - 2 * m, 'WHAT YOU GET', {
        size: s.z(28),
        weight: 600,
        color: MIST,
        sp: 0.16,
      });
      dotted(s, m, k + s.z(34), W - 2 * m, w.hiring.perks, {
        size: s.z(44),
        color: WHITE,
        weight: 500,
        gap: 0.8,
      });
      pill(s, m, H - s.z(200) - s.z(130), W - 2 * m, s.z(130), `Apply today: ${d.phone}`, {
        fill: BRAND,
        color: ON_BRAND,
        size: s.z(50),
      });
      return INK;
    },
  },
  {
    key: 'story-review',
    name: 'Review story',
    kind: 'social',
    sizeKey: 'story',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.logo({ x: m, y: s.z(240), w: W - 2 * m, h: s.z(110) }, { align: 'center' });
      const cy = H * 0.27;
      const ch = H * 0.44;
      s.box(m, cy, W - 2 * m, ch, WHITE, { radius: s.z(44) });
      const x = m + s.z(64);
      const wide = W - 2 * x;
      const quote = { size: s.z(66), weight: 600, align: 'center', lh: 1.24, lines: 6, least: 0.6 } as const;
      const star = s.z(70);
      const all = star * 1.1 + s.z(36) + s.tall(wide, w.review.quote, quote) + s.z(40) + s.z(34) * 1.2;
      const st = stars(s, x, cy + Math.max(s.z(40), (ch - all) / 2), wide, {
        size: star,
        align: 'center',
      });
      const q = s.words(x, st + s.z(36), wide, w.review.quote, quote);
      s.words(x, q + s.z(40), wide, w.review.who, {
        size: s.z(34),
        weight: 600,
        color: GREY,
        align: 'center',
        lines: 1,
        least: 0.7,
      });
      const b = s.words(m, H * 0.755, W - 2 * m, `Book your ${w.visit}`, {
        size: s.z(56),
        weight: 700,
        align: 'center',
        lines: 1,
        least: 0.6,
      });
      s.words(m, b + s.z(14), W - 2 * m, d.phone, {
        size: s.z(70),
        weight: 700,
        color: BRAND_TEXT,
        align: 'center',
        lines: 1,
        least: 0.5,
      });
      return SOFT;
    },
  },
  // ---------------------------------------------------------------------------------------------- wide posts
  {
    key: 'wide-cover',
    name: 'Page cover',
    kind: 'social',
    sizeKey: 'wide',
    draw(s, w, d) {
      const { W, H, m } = s;
      const right = W * 0.36;
      const rx = W - right;
      s.box(rx, 0, right, H, BRAND);
      s.circle(rx + right * 0.4, -H * 0.45, H * 0.95, ON_BRAND, { opacity: 0.08 });
      s.circle(rx + right * 0.3, H * 0.6, H * 0.85, ON_BRAND, { opacity: 0.08 });
      s.logo({ x: m, y: m, w: W * 0.4, h: s.z(150) });
      s.words(m, H * 0.38, rx - 2 * m, w.tagline, {
        size: s.z(112),
        weight: 700,
        lh: 1.05,
        lines: 3,
        least: 0.6,
      });
      s.words(m, H - m - s.z(50), rx - 2 * m, d.website, {
        size: s.z(40),
        weight: 600,
        color: BRAND_TEXT,
        lines: 1,
        least: 0.5,
      });
      s.words(rx + m * 0.6, H * 0.36, right - m * 1.2, 'CALL OR TEXT', {
        size: s.z(30),
        weight: 600,
        color: ON_BRAND,
        sp: 0.16,
        align: 'center',
        opacity: 0.9,
      });
      s.words(rx + m * 0.6, H * 0.36 + s.z(56), right - m * 1.2, d.phone, {
        size: s.z(76),
        weight: 700,
        color: ON_BRAND,
        align: 'center',
        lh: 1.1,
        lines: 1,
        least: 0.4,
      });
      return WHITE;
    },
  },
  {
    key: 'wide-special',
    name: 'Special, wide',
    kind: 'social',
    sizeKey: 'wide',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.circle(-H * 0.45, H * 0.35, H * 1.2, ON_BRAND, { opacity: 0.07 });
      const across = H * 0.74;
      const cx = W - m - across;
      const cy = (H - across) / 2;
      s.circle(cx, cy, across, WHITE);
      s.words(cx + across * 0.14, cy + across * 0.2, across * 0.72, w.special.what.toUpperCase(), {
        size: s.z(28),
        weight: 600,
        color: GREY,
        align: 'center',
        sp: 0.08,
        lines: 1,
        least: 0.55,
      });
      s.words(cx + across * 0.08, cy + across * 0.32, across * 0.84, w.special.price, {
        size: s.z(210),
        weight: 700,
        color: BRAND_TEXT,
        align: 'center',
        lh: 1,
        lines: 1,
        least: 0.4,
      });
      s.words(cx, cy + across * 0.7, across, 'this month only', {
        size: s.z(30),
        color: GREY,
        align: 'center',
      });
      s.logo({ x: m, y: m, w: W * 0.34, h: s.z(110) }, { plate: true, ink: ON_BRAND });
      s.words(m, H * 0.35, cx - 2 * m, w.special.headline, {
        size: s.z(104),
        weight: 700,
        color: ON_BRAND,
        lh: 1.05,
        lines: 3,
        least: 0.55,
      });
      s.words(m, H - m - s.z(52), cx - 2 * m, `Call or text ${d.phone}`, {
        size: s.z(42),
        weight: 600,
        color: ON_BRAND,
        lines: 1,
        least: 0.5,
      });
      return BRAND;
    },
  },
  {
    key: 'wide-event',
    name: 'Event, wide',
    kind: 'social',
    sizeKey: 'wide',
    draw(s, _w, d) {
      const { W, H, m } = s;
      const th = H * 0.56;
      const tw = th * 0.84;
      const ty = (H - th) / 2;
      s.box(m, ty, tw, th, BRAND, { radius: s.z(44) });
      s.words(m, ty + th * 0.13, tw, 'SAT', {
        size: s.z(46),
        weight: 600,
        color: ON_BRAND,
        align: 'center',
        sp: 0.16,
      });
      s.words(m, ty + th * 0.27, tw, '14', {
        size: s.z(230),
        weight: 700,
        color: ON_BRAND,
        align: 'center',
        lh: 1,
      });
      s.words(m, ty + th * 0.77, tw, 'JUNE', {
        size: s.z(44),
        weight: 600,
        color: ON_BRAND,
        align: 'center',
        sp: 0.16,
      });
      const x = m + tw + m;
      const wide = W - x - m;
      const kicker = { size: s.z(30), weight: 600, color: BRAND_TEXT, sp: 0.16 } as const;
      const head = { size: s.z(108), weight: 700, lh: 1.05, lines: 2, least: 0.6 } as const;
      const when = { size: s.z(44), weight: 600 } as const;
      const where = { size: s.z(36), color: BODY, lh: 1.3, lines: 1, least: 0.6 } as const;
      const title = 'Customer appreciation day';
      const day = 'Saturday, June 14, 11 to 3';
      const all =
        s.tall(wide, 'YOU’RE INVITED', kicker) +
        s.z(16) +
        s.tall(wide, title, head) +
        s.z(26) +
        s.tall(wide, day, when) +
        s.z(8) +
        s.tall(wide, d.address, where);
      const k = s.words(x, Math.max(m * 0.8 + s.z(110), (H - all) / 2), wide, 'YOU’RE INVITED', kicker);
      const y = s.words(x, k + s.z(16), wide, title, head);
      const t = s.words(x, y + s.z(26), wide, day, when);
      s.words(x, t + s.z(8), wide, d.address, where);
      s.logo({ x: W * 0.6, y: m * 0.8, w: W * 0.4 - m, h: s.z(90) }, { align: 'right' });
      return SOFT;
    },
  },
];
