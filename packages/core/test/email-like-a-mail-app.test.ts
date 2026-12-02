/**
 * Email that works the way people's mail apps do (a customer, 1 Dec 2026, after pressing Enter to add a line sent a
 * pitch to a client): Enter starts a new line in an email and only Ctrl/⌘+Enter or Send sends it; `**bold**` stars
 * pasted from an AI tool go out bold, not as stars; a sent email shows as it was delivered, signature and all; and an
 * HTML signature's plain text keeps its phone, email and website apart.
 */
import { describe, expect, it } from 'vitest';
import {
  ADDRESS_MENU_WORDS,
  COMPOSER_WORDS,
  composerKeySends,
  emailHtml,
  MAIL_BODY_WORDS,
  withoutBoldStars,
  writtenEmailHtml,
} from '../src/index';
import { signatureTextOfHtml } from '../src/messaging/signature-clean';

const key = (
  k: string,
  mods: Partial<{ shift: boolean; ctrl: boolean; meta: boolean; alt: boolean }> = {},
) => ({
  key: k,
  shiftKey: !!mods.shift,
  ctrlKey: !!mods.ctrl,
  metaKey: !!mods.meta,
  altKey: !!mods.alt,
});

describe('what Enter does in the message box', () => {
  it('starts a new line in an email; Ctrl+Enter or ⌘+Enter sends it', () => {
    expect(composerKeySends(key('Enter'), true)).toBe(false);
    expect(composerKeySends(key('Enter', { shift: true }), true)).toBe(false);
    expect(composerKeySends(key('Enter', { ctrl: true }), true)).toBe(true);
    expect(composerKeySends(key('Enter', { meta: true }), true)).toBe(true);
  });

  it('still sends a text, a chat or a Messenger reply on Enter, with Shift+Enter adding a line', () => {
    expect(composerKeySends(key('Enter'), false)).toBe(true);
    expect(composerKeySends(key('Enter', { shift: true }), false)).toBe(false);
    expect(composerKeySends(key('Enter', { ctrl: true }), false)).toBe(true);
  });

  it('never sends while a character is still being chosen, with Alt, or on another key', () => {
    expect(composerKeySends({ ...key('Enter'), isComposing: true }, false)).toBe(false);
    expect(composerKeySends({ ...key('Enter', { ctrl: true }), isComposing: true }, true)).toBe(
      false,
    );
    expect(composerKeySends(key('Enter', { alt: true }), false)).toBe(false);
    expect(composerKeySends(key('a', { ctrl: true }), true)).toBe(false);
  });

  it('says so under the box, with the Mac’s key on a Mac', () => {
    expect(COMPOSER_WORDS.emailEnterSends(true)).toBe('⌘+Enter sends · Enter adds a line');
    expect(COMPOSER_WORDS.emailEnterSends(false)).toBe('Ctrl+Enter sends · Enter adds a line');
    expect(COMPOSER_WORDS.emailSendTitle(false)).toBe('Send (Ctrl+Enter)');
    expect(COMPOSER_WORDS.enterSends).toBe('Enter sends · Shift+Enter adds a line');
  });
});

describe('**bold** stars pasted from an AI tool', () => {
  it('go out bold in the HTML, not as stars', () => {
    const html = emailHtml('1. **Monthly cost.** My original estimate was low.');
    expect(html).toContain('<strong>Monthly cost.</strong> My original estimate was low.');
    expect(html).not.toContain('**');
  });

  it('come off the plain text part', () => {
    expect(withoutBoldStars('1. **Monthly cost.** My estimate.\n**Two** and **three**')).toBe(
      '1. Monthly cost. My estimate.\nTwo and three',
    );
  });

  it('leave a lone star, maths and stars that don’t hug words as they were typed', () => {
    for (const typed of ['2 ** 3 = 8', 'a * b', '** not bold**', '**not bold **', '**\nno\n**'])
      expect(withoutBoldStars(typed)).toBe(typed);
    expect(emailHtml('2 ** 3 = 8')).toContain('2 ** 3 = 8');
  });

  it('keep a link inside them a working link', () => {
    const html = emailHtml('See **https://example.com/quote** today');
    expect(html).toContain('<strong><a href="https://example.com/quote"');
    expect(html).toContain('>https://example.com/quote</a></strong>');
  });

  it('stay escaped: what’s between them is never HTML', () => {
    expect(emailHtml('**<b>x</b>**')).toContain('<strong>&lt;b&gt;x&lt;/b&gt;</strong>');
  });
});

describe('a sent email, as it was delivered', () => {
  it('is the words with the HTML signature it kept under them', () => {
    const html = writtenEmailHtml('Hi Alyssa,\n\nThanks again.', {
      text: 'Blake',
      html: '<table><tr><td>BLAKE BURROUGHS | FOUNDER</td></tr></table>',
    });
    expect(html).toBe(
      emailHtml(
        'Hi Alyssa,\n\nThanks again.',
        null,
        null,
        '<div class="hfos-signature" style="margin:20px 0 0;font-size:14px;line-height:1.5;color:#191d25"><table><tr><td>BLAKE BURROUGHS | FOUNDER</td></tr></table></div>',
      ),
    );
  });

  it('draws a plain text signature as HTML, and has none when it went without one', () => {
    expect(writtenEmailHtml('Hi', { text: 'Blake\n719-623-2211', html: null })).toContain(
      'Blake<br>719-623-2211',
    );
    expect(writtenEmailHtml('Hi', null)).toBe(emailHtml('Hi'));
    expect(MAIL_BODY_WORDS.asDelivered('Your quote')).toBe('Your quote, as it was delivered');
  });
});

describe('an HTML signature’s plain text', () => {
  it('keeps table cells and icons apart instead of running them together', () => {
    const html =
      '<table><tr><td><b>BLAKE BURROUGHS</b> | FOUNDER</td></tr><tr>' +
      '<td><a href="tel:7196232211">719-623-2211</a></td><td><a href="mailto:b@x.digital">blake@burroughs.digital</a></td>' +
      '<td><img src="https://x.digital/i.png"></td><td><a href="https://burroughs.digital">burroughs.digital</a></td>' +
      '</tr></table><p>Marketing You Can Measure</p>';
    expect(signatureTextOfHtml(html)).toBe(
      'BLAKE BURROUGHS | FOUNDER\n719-623-2211 blake@burroughs.digital burroughs.digital\n\nMarketing You Can Measure',
    );
  });

  it('leaves words in one line as they were', () => {
    expect(signatureTextOfHtml('<p>Phone: <b>719</b>-623-2211</p>')).toBe('Phone: 719-623-2211');
  });
});

describe('the Inbox’s address menu', () => {
  it('names what it’s on', () => {
    expect(ADDRESS_MENU_WORDS.label(null)).toBe('Show email to: All addresses');
    expect(ADDRESS_MENU_WORDS.label('office@x.com')).toBe('Show email to: office@x.com');
  });
});
