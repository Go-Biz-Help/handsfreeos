/**
 * Cutting text short never cuts a character in half (29 Nov 2026): Social Outreach's Instagram stopped for a day on a
 * post cut short at 200 for its card, between the two halves of "😂".
 */
import { describe, expect, it } from 'vitest';
import { postParts, SEND_POST_MOST } from '../src/addons/outreach/sends';
import { wholeStart } from '../src/whole-characters';

/** True when every two-unit character in `text` is whole. */
const whole = (text: string): boolean =>
  !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(text);

describe('wholeStart', () => {
  it('cuts at the count asked for, or one sooner rather than end on half a character', () => {
    expect(wholeStart('Hello there', 5)).toBe('Hello');
    expect(wholeStart('Hi', 5)).toBe('Hi');
    expect(wholeStart('ab😂cd', 3)).toBe('ab');
    expect(wholeStart('ab😂cd', 4)).toBe('ab😂');
    expect(wholeStart('😂', 1)).toBe('');
    expect(wholeStart('abc', 0)).toBe('');
  });

  it('always gives whole characters, within the count', () => {
    const text = 'Go 👍🏽 team! 🇺🇸 ✨ 😂😂 '.repeat(4);
    for (let n = 0; n <= text.length; n++) {
      const start = wholeStart(text, n);
      expect(start.length).toBeLessThanOrEqual(n);
      expect(start.length).toBeGreaterThanOrEqual(n - 1);
      expect(whole(start)).toBe(true);
      expect(text.startsWith(start)).toBe(true);
    }
  });
});

describe('postParts', () => {
  it('cuts a post that ends its first 199 on half an emoji before the emoji (Instagram, 29 Nov)', () => {
    const start = 'x'.repeat(SEND_POST_MOST - 2);
    const body = `${start}😂 and the rest of the post`;
    const { post, postWhole } = postParts(body, SEND_POST_MOST);
    expect(post).toBe(`${start}…`);
    expect(whole(post)).toBe(true);
    expect(post.length).toBeLessThanOrEqual(SEND_POST_MOST);
    expect(postWhole).toBe(body);
  });

  it('keeps an emoji that fits whole', () => {
    const start = 'x'.repeat(SEND_POST_MOST - 3);
    const { post } = postParts(`${start}😂 and more`, SEND_POST_MOST);
    expect(post).toBe(`${start}😂…`);
  });
});
