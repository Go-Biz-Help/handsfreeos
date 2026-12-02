/**
 * Email that works the way people's mail apps do (a customer, 1 Dec 2026, after pressing Enter to add a line sent a
 * pitch to a client): Enter starts a new line in an email and only Ctrl/⌘+Enter or Send sends it; `**bold**` stars
 * pasted from an AI tool go out bold, not as stars; a sent email shows as it was delivered, signature and all; and an
 * HTML signature's plain text keeps its phone, email and website apart. Then (2 Dec): send later, so an email written
 * at 1 AM goes at 8, and Reply and Reply all on each email in the thread.
 */
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ADDRESS_MENU_WORDS,
  COMPOSER_WORDS,
  composerKeySends,
  emailHtml,
  MAIL_BODY_WORDS,
  MessageSendInput,
  offersReplyAll,
  pickedSendTime,
  REPLY_WORDS,
  replyAllCopies,
  replyAllPeople,
  replySubjectOf,
  SEND_LATER_WORDS,
  sendLaterChoices,
  sendLaterStart,
  sendsWhen,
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

describe('send later', () => {
  const TZ = 'America/Chicago';
  // Tue 1 Dec 2026, 6:58 PM in Chicago.
  const evening = new Date('2026-12-02T00:58:00Z');
  // Wed 2 Dec 2026, 1:10 AM in Chicago: still last night.
  const oneAm = new Date('2026-12-02T07:10:00Z');

  it('offers tomorrow morning and afternoon and Monday morning, where the business is', () => {
    const c = sendLaterChoices(TZ, evening);
    expect(c.map((x) => [x.key, x.label, x.when])).toEqual([
      ['morning', 'Tomorrow morning', 'Wed 8:00 AM'],
      ['afternoon', 'Tomorrow afternoon', 'Wed 1:00 PM'],
      ['monday', 'Monday morning', 'Mon 8:00 AM'],
    ]);
    expect(c[0]!.at.toISOString()).toBe('2026-12-02T14:00:00.000Z');
    expect(c[2]!.at.toISOString()).toBe('2026-12-07T14:00:00.000Z');
  });

  it('at 1 AM, “morning” is this morning', () => {
    const c = sendLaterChoices(TZ, oneAm);
    expect(c[0]).toMatchObject({ label: 'This morning', when: '8:00 AM' });
    expect(c[0]!.at.toISOString()).toBe('2026-12-02T14:00:00.000Z');
    expect(c[1]).toMatchObject({ label: 'This afternoon', when: '1:00 PM' });
  });

  it('leaves Monday out when tomorrow morning already is Monday’s', () => {
    const sunday = new Date('2026-12-06T20:00:00Z');
    expect(sendLaterChoices(TZ, sunday).map((c) => c.key)).toEqual(['morning', 'afternoon']);
  });

  it('turns a picked date and time into the moment it goes, and refuses the past or past a year', () => {
    expect(pickedSendTime('2026-12-14', '08:30', TZ, evening)).toEqual({
      ok: true,
      at: new Date('2026-12-14T14:30:00.000Z'),
    });
    expect(pickedSendTime('2026-12-01', '08:00', TZ, evening)).toEqual({
      ok: false,
      error: SEND_LATER_WORDS.past,
    });
    expect(pickedSendTime('2028-01-01', '08:00', TZ, evening)).toEqual({
      ok: false,
      error: SEND_LATER_WORDS.tooFar,
    });
    expect(pickedSendTime('', '08:00', TZ, evening)).toEqual({
      ok: false,
      error: SEND_LATER_WORDS.pickBoth,
    });
    expect(sendLaterStart(TZ, evening)).toEqual({ date: '2026-12-02', time: '08:00' });
  });

  it('says when it goes under the email, and in the toast', () => {
    const chris = { fullName: 'Chris Lane' };
    expect(SEND_LATER_WORDS.line(chris, '2026-12-02T14:00:00Z', TZ, evening)).toBe(
      'Chris · Sends tomorrow at 8:00 AM',
    );
    expect(sendsWhen('2026-12-02T03:00:00Z', TZ, evening)).toBe('today at 9:00 PM');
    expect(sendsWhen('2026-12-04T14:00:00Z', TZ, evening)).toBe('Friday at 8:00 AM');
    expect(sendsWhen('2026-12-14T14:30:00Z', TZ, evening)).toBe('Mon, Dec 14 at 8:30 AM');
    expect(sendsWhen('2027-01-04T14:00:00Z', TZ, evening)).toBe('Mon, Jan 4, 2027 at 8:00 AM');
    expect(SEND_LATER_WORDS.scheduled('Alyssa', '2026-12-02T14:00:00Z', TZ, evening)).toBe(
      'Your email to Alyssa will go tomorrow at 8:00 AM.',
    );
    expect(SEND_LATER_WORDS.zone(TZ)).toBe('Times are in Central Time, where your business is.');
  });

  it('is only for emails a person writes, and never with a campaign', () => {
    const base = {
      workspaceId: randomUUID(),
      conversationId: randomUUID(),
      body: 'Hi',
      sendAt: '2026-12-02T14:00:00.000Z',
    };
    expect(MessageSendInput.safeParse({ ...base, channel: 'email' }).success).toBe(true);
    const text = MessageSendInput.safeParse({ ...base, channel: 'sms' });
    expect(text.success).toBe(false);
    expect(text.error?.issues[0]?.path).toEqual(['sendAt']);
    expect(
      MessageSendInput.safeParse({ ...base, channel: 'email', campaignRecipientId: randomUUID() })
        .success,
    ).toBe(false);
  });
});

describe('Reply and Reply all on an email', () => {
  const customer = 'apoppell@farmersagent.com';
  const theirs = {
    fromAddress: customer,
    toAddresses: ['blake@burroughs.digital'],
    ccAddresses: [],
    subject: 'A few questions',
  };

  it('offers Reply all only when someone else was on it', () => {
    expect(offersReplyAll(theirs, customer)).toBe(false);
    const copied = { ...theirs, ccAddresses: ['Partner@Farmers.com'] };
    expect(offersReplyAll(copied, customer)).toBe(true);
    const ours = {
      fromAddress: 'blake@burroughs.digital',
      toAddresses: [customer],
      ccAddresses: [],
      subject: 'Re: A few questions',
    };
    expect(offersReplyAll(ours, customer)).toBe(false);
    expect(
      offersReplyAll({ ...ours, ccAddresses: ['office@burroughs.digital', 'x@y.com'] }, customer),
    ).toBe(true);
  });

  it('copies in everyone else, never the customer or the business’s own addresses', () => {
    const many = {
      ...theirs,
      toAddresses: ['blake@burroughs.digital', 'office@burroughs.digital'],
      ccAddresses: ['partner@farmers.com', 'APOPPELL@farmersagent.com'],
    };
    expect(replyAllPeople(many, customer)).toEqual([
      'blake@burroughs.digital',
      'office@burroughs.digital',
      'partner@farmers.com',
    ]);
    expect(
      replyAllCopies(many, customer, ['Blake@burroughs.digital', 'office@burroughs.digital', null]),
    ).toEqual(['partner@farmers.com']);
  });

  it('answers under the email’s own subject, and says which one above the box', () => {
    expect(replySubjectOf(theirs)).toBe('Re: A few questions');
    expect(replySubjectOf({ ...theirs, subject: 'RE: Quote' })).toBe('RE: Quote');
    expect(REPLY_WORDS.replyingTo(false, 'A few questions')).toBe('Replying to “A few questions”');
    expect(REPLY_WORDS.replyingTo(true, null)).toBe('Replying to all on “(no subject)”');
  });
});
