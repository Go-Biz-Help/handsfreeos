/**
 * JSON text the database will take (29 Nov 2026): half of a two-unit character, which `JSON.stringify` writes as an
 * escape like `\ud83d`, becomes `\ufffd` ("�"), as it does in a text column. Everything else is left exactly as it was.
 * The database half of it is "keeps an answer with half an emoji in it" in command-receipts.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { wellFormedJson } from '../src/client';

const HIGH = '😂'.charAt(0);
const LOW = '😂'.charAt(1);

describe('wellFormedJson', () => {
  it('leaves text with no half in it as it is', () => {
    const text = JSON.stringify({ post: 'In clips 😂 at last', n: 1.5, list: ['a', null, true] });
    expect(wellFormedJson(text)).toBe(text);
    expect(wellFormedJson('{"a":"\\u00e9 \\n \\\\"}')).toBe('{"a":"\\u00e9 \\n \\\\"}');
  });

  it('turns each half on its own into "�", wherever it is', () => {
    const value = {
      post: `so we didn’t get him in any clips! ${HIGH}…`,
      back: LOW,
      [`key ${HIGH}`]: [`${LOW}${HIGH}`, `${HIGH}${HIGH}${LOW}`],
    };
    const text = wellFormedJson(JSON.stringify(value));
    expect(JSON.parse(text)).toEqual({
      post: 'so we didn’t get him in any clips! \ufffd…',
      back: '\ufffd',
      'key \ufffd': ['\ufffd\ufffd', '\ufffd😂'],
    });
  });

  it('keeps a whole character written as two escapes, in either case', () => {
    expect(wellFormedJson('["\\ud83d\\ude02","\\uD83D\\uDE02"]')).toBe(
      '["\\ud83d\\ude02","\\uD83D\\uDE02"]',
    );
    expect(wellFormedJson('["\\uD83D x"]')).toBe('["\\ufffd x"]');
  });

  it('never reads an escaped backslash as the start of an escape', () => {
    const text = JSON.stringify({ path: 'C:\\ud83d', more: `\\${HIGH}` });
    expect(JSON.parse(wellFormedJson(text))).toEqual({ path: 'C:\\ud83d', more: '\\\ufffd' });
  });
});
