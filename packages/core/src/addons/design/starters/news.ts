/**
 * The ready-made newsletters and email headers (docs/designstudio.md, "Ready-made templates"): a letter page to
 * print or attach, and the picture at the top of a campaign email. Drawn from scratch; every word is a place to start.
 */
import type { StarterDef } from './def';
import { dotted, numbered } from './parts';
import {
  BODY,
  BRAND,
  BRAND_TEXT,
  DEEP,
  GREY,
  HAIRLINE,
  INK,
  MIST,
  ON_BRAND,
  ON_DEEP,
  SOFT,
  WHITE,
} from './sketch';

export const NEWS: readonly StarterDef[] = [
  {
    key: 'newsletter-monthly',
    name: 'Monthly news',
    kind: 'newsletter',
    sizeKey: 'newsletter',
    draw(s, w, d) {
      const { W, H, m } = s;
      const band = H * 0.175;
      s.box(0, 0, W, band, BRAND);
      s.words(m, band * 0.2, W - 2 * m, d.name.toUpperCase(), {
        size: s.z(17),
        weight: 600,
        color: ON_BRAND,
        sp: 0.14,
        lines: 1,
        least: 0.6,
      });
      s.words(m, band * 0.34, W - 2 * m, 'The Monthly Update', {
        size: s.z(74),
        weight: 700,
        color: ON_BRAND,
        lh: 1.08,
        lines: 1,
        least: 0.6,
      });
      s.words(m, band * 0.76, W - 2 * m, 'News, tips and an offer, just for our customers', {
        size: s.z(20),
        color: ON_BRAND,
        opacity: 0.9,
        lines: 1,
        least: 0.7,
      });
      const top = band + s.z(48);
      const left = W * 0.54;
      s.line(m, top, s.z(100), BRAND, s.z(5));
      let y = s.words(m, top + s.z(24), left, w.news.title, {
        size: s.z(39),
        weight: 700,
        lh: 1.14,
        lines: 3,
        least: 0.75,
      });
      y = s.words(m, y + s.z(18), left, w.news.body, { size: s.z(20), color: BODY, lh: 1.54 });
      const cx = m + left + s.z(38);
      const cw = W - m - cx;
      const ch = s.z(372);
      s.box(cx, top, cw, ch, SOFT, { radius: s.z(20) });
      const pad = s.z(26);
      let cy = s.words(cx + pad, top + pad, cw - 2 * pad, w.special.kicker.toUpperCase(), {
        size: s.z(15),
        weight: 600,
        color: BRAND_TEXT,
        sp: 0.1,
        lines: 2,
      });
      cy = s.words(cx + pad, cy + s.z(10), cw - 2 * pad, w.special.price, {
        size: s.z(56),
        weight: 700,
        color: INK,
        lh: 1.05,
        lines: 1,
        least: 0.5,
      });
      cy = s.words(cx + pad, cy + s.z(4), cw - 2 * pad, w.special.what, {
        size: s.z(22),
        weight: 600,
        lh: 1.25,
        lines: 2,
      });
      s.words(cx + pad, cy + s.z(16), cw - 2 * pad, 'Book this month and mention this newsletter.', {
        size: s.z(17),
        color: BODY,
        lh: 1.45,
      });
      s.words(cx + pad, top + ch - pad - s.z(26), cw - 2 * pad, d.phone, {
        size: s.z(23),
        weight: 700,
        color: BRAND_TEXT,
        lines: 1,
        least: 0.6,
      });
      const rule = Math.max(y, top + ch) + s.z(40);
      s.line(m, rule, W - 2 * m, HAIRLINE, s.z(2));
      const t = s.words(m, rule + s.z(30), W - 2 * m, w.tip.title, {
        size: s.z(30),
        weight: 700,
        lines: 1,
        least: 0.7,
      });
      const end = numbered(s, m, t + s.z(20), W - 2 * m, w.tip.steps, {
        size: s.z(20),
        color: BODY,
        weight: 400,
        gap: 0.55,
      });
      const fh = H * 0.1;
      // What a customer said, in the room that's left above the foot.
      const qy = end + s.z(38);
      const qh = Math.max(s.z(150), H - fh - s.z(40) - qy);
      s.box(m, qy, W - 2 * m, qh, SOFT, { radius: s.z(20) });
      const qx = m + s.z(36);
      const qw = W - 2 * qx;
      const quote = { size: s.z(24), weight: 600, lh: 1.36, lines: 3, least: 0.8 } as const;
      const said = `“${w.review.quote}”`;
      const qt = s.tall(qw, said, quote) + s.z(14) + s.z(16) * 1.2;
      const qe = s.words(qx, qy + Math.max(s.z(18), (qh - qt) / 2), qw, said, quote);
      s.words(qx, qe + s.z(14), qw, w.review.who.toUpperCase(), {
        size: s.z(16),
        weight: 600,
        color: BRAND_TEXT,
        sp: 0.12,
        lines: 1,
      });
      s.box(0, H - fh, W, fh, INK);
      s.words(m, H - fh + fh * 0.22, W - 2 * m, `Call ${d.phone}  ·  ${d.website}`, {
        size: s.z(25),
        weight: 600,
        color: WHITE,
        align: 'center',
        lines: 1,
        least: 0.55,
      });
      s.words(
        m,
        H - fh + fh * 0.6,
        W - 2 * m,
        d.license ? `License ${d.license}  ·  ${d.address}` : d.address,
        { size: s.z(16), color: MIST, align: 'center', lines: 1, least: 0.6 },
      );
    },
  },
  {
    key: 'newsletter-columns',
    name: 'Two columns',
    kind: 'newsletter',
    sizeKey: 'newsletter',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.logo({ x: m, y: m * 0.8, w: W * 0.46, h: s.z(66) });
      s.words(W * 0.5, m * 0.8 + s.z(22), W * 0.5 - m, 'NEWSLETTER', {
        size: s.z(18),
        weight: 600,
        color: GREY,
        sp: 0.2,
        align: 'right',
      });
      const rule = m * 0.8 + s.z(66) + s.z(26);
      s.line(m, rule, W - 2 * m, BRAND, s.z(8));
      let y = s.words(m, rule + s.z(44), W - 2 * m, w.news.title, {
        size: s.z(62),
        weight: 700,
        lh: 1.08,
        lines: 2,
        least: 0.6,
      });
      y += s.z(30);
      const gap = s.z(40);
      const col = (W - 2 * m - gap) / 2;
      const [first = '', second = ''] = w.news.body.split('\n\n');
      const a = s.words(m, y, col, first, { size: s.z(21), color: BODY, lh: 1.56 });
      const b = s.words(m + col + gap, y, col, second, { size: s.z(21), color: BODY, lh: 1.56 });
      const next = Math.max(a, b) + s.z(42);
      s.line(m, next, W - 2 * m, HAIRLINE, s.z(2));
      const h1 = s.words(m, next + s.z(30), col, w.tip.title, {
        size: s.z(29),
        weight: 700,
        color: BRAND_TEXT,
        lh: 1.15,
        lines: 2,
      });
      const l = dotted(s, m, h1 + s.z(18), col, w.tip.steps, { size: s.z(21), gap: 0.5 });
      const h2 = s.words(m + col + gap, next + s.z(30), col, 'This month’s offer', {
        size: s.z(29),
        weight: 700,
        color: BRAND_TEXT,
        lh: 1.15,
      });
      const o = s.words(m + col + gap, h2 + s.z(14), col, `${w.special.price} ${w.special.what}`, {
        size: s.z(30),
        weight: 700,
        lh: 1.2,
        lines: 2,
        least: 0.7,
      });
      const r = s.words(m + col + gap, o + s.z(10), col, 'Mention this newsletter when you book.', {
        size: s.z(21),
        color: BODY,
        lh: 1.5,
      });
      const fh = H * 0.105;
      // One thing to shout about, in the room that's left above the foot.
      const by = Math.max(l, r) + s.z(46);
      const bh = Math.max(s.z(170), H - fh - s.z(46) - by);
      s.box(m, by, W - 2 * m, bh, BRAND, { radius: s.z(22) });
      const bx = m + s.z(40);
      const bw = W - 2 * bx;
      const big = { size: s.z(50), weight: 700, lh: 1.08, lines: 2, least: 0.6 } as const;
      const small = { size: s.z(22), lh: 1.4, lines: 2, least: 0.8 } as const;
      const bt = s.tall(bw, w.announce.headline, big) + s.z(12) + s.tall(bw, w.announce.sub, small);
      const be = s.words(bx, by + Math.max(s.z(20), (bh - bt) / 2), bw, w.announce.headline, {
        ...big,
        color: ON_BRAND,
      });
      s.words(bx, be + s.z(12), bw, w.announce.sub, { ...small, color: ON_BRAND, opacity: 0.92 });
      s.box(0, H - fh, W, fh, SOFT);
      s.words(m, H - fh + (fh - s.z(26) * 1.2) / 2, W * 0.5, d.phone, {
        size: s.z(26),
        weight: 700,
        color: BRAND_TEXT,
        lines: 1,
        least: 0.6,
      });
      s.words(W * 0.45, H - fh + (fh - s.z(17) * 1.5 * 2) / 2, W * 0.55 - m, `${d.website}\n${d.address}`, {
        size: s.z(17),
        color: BODY,
        align: 'right',
        lh: 1.5,
        lines: 2,
        least: 0.7,
      });
    },
  },
  {
    key: 'newsletter-letter',
    name: 'A note from us',
    kind: 'newsletter',
    sizeKey: 'newsletter',
    draw(s, w, d) {
      const { W, H, m } = s;
      const x = m * 0.75;
      const cw = W - 2 * x;
      s.box(x, x, cw, H - 2 * x, WHITE, { radius: s.z(18) });
      const pad = s.z(64);
      s.logo({ x: x + pad, y: x + pad * 0.85, w: cw - 2 * pad, h: s.z(80) }, { align: 'center' });
      let y = x + pad * 0.85 + s.z(80) + s.z(40);
      s.line((W - s.z(70)) / 2, y, s.z(70), BRAND, s.z(5));
      y = s.words(x + pad, y + s.z(44), cw - 2 * pad, 'A note from our team', {
        size: s.z(54),
        weight: 700,
        align: 'center',
        lh: 1.1,
        lines: 2,
      });
      y = s.words(
        x + pad,
        y + s.z(40),
        cw - 2 * pad,
        `Hello, neighbor.\n\n${w.news.body}\n\n${w.thanks}`,
        { size: s.z(23.5), color: BODY, lh: 1.6 },
      );
      y = s.words(x + pad, y + s.z(34), cw - 2 * pad, `The team at ${d.name}`, {
        size: s.z(25),
        weight: 700,
        color: BRAND_TEXT,
        lines: 2,
      });
      s.words(
        x + pad,
        y + s.z(44),
        cw - 2 * pad,
        `P.S. ${w.special.price} ${w.special.what} this month. Mention this note when you book.`,
        { size: s.z(21), color: GREY, lh: 1.5 },
      );
      s.line(x + pad, H - x - s.z(96), cw - 2 * pad, HAIRLINE, s.z(2));
      s.words(x + pad, H - x - s.z(70), cw - 2 * pad, `${d.phone}  ·  ${d.website}`, {
        size: s.z(19),
        weight: 600,
        align: 'center',
        lines: 1,
        least: 0.6,
      });
      return SOFT;
    },
  },
  {
    key: 'email-news',
    name: 'Newsletter header',
    kind: 'newsletter',
    sizeKey: 'email',
    draw(s, _w, d) {
      const { W, H, m } = s;
      s.circle(W * 0.66, -H * 0.5, H * 1.5, ON_BRAND, { opacity: 0.09 });
      s.circle(W * 0.8, H * 0.36, H * 1.05, ON_BRAND, { opacity: 0.09 });
      s.logo({ x: m, y: m, w: W * 0.36, h: s.z(120) }, { plate: true, ink: ON_BRAND });
      const y = s.words(m, H * 0.42, W * 0.7, 'This month’s news', {
        size: s.z(150),
        weight: 700,
        color: ON_BRAND,
        lh: 1.04,
        lines: 2,
        least: 0.6,
      });
      s.words(m, Math.min(y + s.z(40), H - m - s.z(50)), W * 0.7, `Tips, news and an offer from ${d.name}`, {
        size: s.z(40),
        color: ON_BRAND,
        opacity: 0.92,
        lines: 1,
        least: 0.5,
      });
      return BRAND;
    },
  },
  {
    key: 'email-offer',
    name: 'Offer header',
    kind: 'newsletter',
    sizeKey: 'email',
    draw(s, w, d) {
      const { W, H, m } = s;
      const left = W * 0.4;
      s.box(0, 0, left, H, BRAND);
      s.words(m * 0.6, H * 0.2, left - m * 1.2, w.special.kicker.toUpperCase(), {
        size: s.z(32),
        weight: 600,
        color: ON_BRAND,
        sp: 0.12,
        align: 'center',
        lines: 2,
      });
      s.words(m * 0.6, H * 0.34, left - m * 1.2, w.special.price, {
        size: s.z(210),
        weight: 700,
        color: ON_BRAND,
        align: 'center',
        lh: 1,
        lines: 1,
        least: 0.35,
      });
      s.words(m * 0.6, H * 0.7, left - m * 1.2, w.special.what, {
        size: s.z(42),
        weight: 600,
        color: ON_BRAND,
        align: 'center',
        lh: 1.2,
        lines: 2,
        least: 0.6,
      });
      const x = left + m * 1.1;
      const wide = W - x - m;
      s.logo({ x, y: m, w: wide, h: s.z(96) });
      const y = s.words(x, H * 0.36, wide, w.special.headline, {
        size: s.z(96),
        weight: 700,
        lh: 1.08,
        lines: 3,
        least: 0.55,
      });
      s.words(x, Math.max(y + s.z(30), H - m - s.z(54)), wide, `Call or text ${d.phone}`, {
        size: s.z(42),
        weight: 700,
        color: BRAND_TEXT,
        lines: 1,
        least: 0.5,
      });
    },
  },
  {
    key: 'email-holiday',
    name: 'Holiday greeting',
    kind: 'newsletter',
    sizeKey: 'email',
    draw(s, _w, d) {
      const { W, H, m } = s;
      s.circle(-H * 0.3, -H * 0.3, H * 0.9, BRAND, { opacity: 0.5 });
      s.circle(W - H * 0.55, H * 0.55, H * 0.9, BRAND, { opacity: 0.5 });
      s.circle(W * 0.13, H * 0.88, s.z(26), ON_DEEP, { opacity: 0.5 });
      s.circle(W * 0.78, H * 0.2, s.z(34), ON_DEEP, { opacity: 0.5 });
      s.circle(W * 0.7, H * 0.12, s.z(16), ON_DEEP, { opacity: 0.5 });
      s.words(m, H * 0.2, W - 2 * m, 'WARM WISHES', {
        size: s.z(34),
        weight: 600,
        color: ON_DEEP,
        sp: 0.26,
        align: 'center',
        opacity: 0.85,
      });
      s.words(m, H * 0.32, W - 2 * m, 'Happy holidays', {
        size: s.z(190),
        weight: 700,
        italic: true,
        font: 'Playfair Display',
        color: ON_DEEP,
        align: 'center',
        lh: 1.1,
      });
      s.words(m * 2, H * 0.74, W - 4 * m, `from all of us at ${d.name}`, {
        size: s.z(44),
        color: ON_DEEP,
        align: 'center',
        lines: 1,
        least: 0.5,
      });
      return DEEP;
    },
  },
  {
    key: 'email-welcome',
    name: 'Welcome header',
    kind: 'newsletter',
    sizeKey: 'email',
    draw(s, w, d) {
      const { W, H, m } = s;
      s.box(0, H - s.z(26), W, s.z(26), BRAND);
      s.circle(W - H * 0.62, -H * 0.2, H * 0.9, BRAND, { opacity: 0.14 });
      s.logo({ x: m, y: m, w: W * 0.4, h: s.z(110) });
      const y = s.words(m, H * 0.36, W * 0.72, 'Welcome. We’re glad you’re here.', {
        size: s.z(118),
        weight: 700,
        lh: 1.06,
        lines: 2,
        least: 0.6,
      });
      s.words(m, Math.min(y + s.z(44), H - m - s.z(80)), W * 0.72, `${w.tagline}  ·  ${d.phone}`, {
        size: s.z(38),
        weight: 500,
        color: BRAND_TEXT,
        lines: 1,
        least: 0.5,
      });
      return SOFT;
    },
  },
];
