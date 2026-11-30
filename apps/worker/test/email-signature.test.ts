/**
 * A person's own signature on the email they wrote (core's messaging/signature.ts): the plain text part under the
 * usual "-- " line, the HTML under the words, and the kept HTML cleaned once more before it goes.
 */
import { describe, expect, it } from 'vitest';
import { emailParts } from '../src/email/render';

describe('an email’s two parts with its signature', () => {
  it('goes without one when the email kept none', () => {
    const parts = emailParts({ bodyText: 'Hi Mike', signature: null });
    expect(parts.text).toBe('Hi Mike');
    expect(parts.html).not.toContain('hfos-signature');
  });

  it('puts the plain text under “-- ” and the HTML under the words', () => {
    const parts = emailParts({
      bodyText: 'Hi Mike,\nThursday works.',
      signature: { text: 'Dana Reyes\nOwner', html: '<b>Dana Reyes</b><br>Owner' },
    });
    expect(parts.text).toBe('Hi Mike,\nThursday works.\n\n-- \nDana Reyes\nOwner');
    expect(parts.html).toContain('<b>Dana Reyes</b>');
    expect(parts.html.indexOf('Thursday works.')).toBeLessThan(parts.html.indexOf('Dana Reyes'));
  });

  it('never sends HTML it didn’t clean, whatever the row holds', () => {
    const parts = emailParts({
      bodyText: 'Hi',
      signature: { text: '', html: '<b onmouseover="x()">Dana</b><script>steal()</script>' },
    });
    expect(parts.html).not.toMatch(/script|onmouseover|steal/);
    expect(parts.html).toContain('<b>Dana</b>');
    // With only the HTML one, the plain text part is made from it.
    expect(parts.text).toBe('Hi\n\n-- \nDana');
  });
});
