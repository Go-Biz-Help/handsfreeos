/**
 * The inbox's logic and words (M10), which the web and the phone app both show: times, the list's rows and chips,
 * a thread's items, the composer, a conversation's banners, the AI teammate's words and drafts, and calls.
 */
import { describe, expect, it } from 'vitest';
import {
  approvedToast,
  boxLabel,
  callCardWords,
  canTextOf,
  closedBanner,
  COMPOSE_WORDS,
  composeDefault,
  composeFromChoices,
  composeFromPick,
  composeMissing,
  composerPlaceholder,
  composeTargets,
  PENDING_REPLY_WORDS,
  portalReplyLine,
  CONVERSATION_DONE,
  conversationChips,
  crossChannelCanText,
  dayDivider,
  decideRefusal,
  deliveryStateOf,
  deliveryWords,
  draftActionLine,
  draftShort,
  draftTitle,
  DRAFT_WORDS,
  emailNote,
  emailStatusLine,
  expiresLine,
  handBackQuestion,
  handedLine,
  handlingView,
  handoffWhy,
  handoverNote,
  heldLine,
  heldWhen,
  inboxEmptyWords,
  INBOX_SHOW,
  INBOX_SHOW_LABELS,
  INBOX_SHOW_NOTES,
  inboxShowOf,
  inboxShowPick,
  INBOX_STATUS_HOME,
  INBOX_STATUSES,
  OTHER_STATUSES_WORDS,
  otherStatuses,
  searchesOtherStatuses,
  unreadFilterLabel,
  keywordLine,
  listTime,
  notCustomerBanner,
  previewLine,
  progressShort,
  quietQuestion,
  SENT_WORDS,
  quietStrip,
  rejectedToast,
  segmentCounterLabel,
  senderOf,
  snoozedBanner,
  snoozeOptions,
  takeOverToast,
  teammateLabel,
  textFailureHelp,
  textNote,
  threadChannelLine,
  THREAD_WORDS,
  waitingFor,
  zonedWhen,
  type DraftFacts,
  type RowFacts,
  type ThreadItemFacts,
} from '../src/index';

const TZ = 'America/Chicago';
const ME = 'u-dale';

describe('times', () => {
  it('says how long a customer has waited', () => {
    expect(waitingFor(0)).toBe('just now');
    expect(waitingFor(10, { capital: true })).toBe('Waiting 10 min');
    expect(waitingFor(125)).toBe('waiting 2 h');
    expect(waitingFor(60 * 50, { short: true })).toBe('2 d');
  });

  it('puts a time on a row: today, yesterday, this week, then the date', () => {
    const now = new Date(2026, 8, 17, 11, 0);
    expect(listTime(new Date(2026, 8, 17, 10, 24).toISOString(), now)).toBe('10:24 AM');
    expect(listTime(new Date(2026, 8, 17, 0, 5).toISOString(), now)).toBe('12:05 AM');
    expect(listTime(new Date(2026, 8, 16, 18, 0).toISOString(), now)).toBe('Yesterday');
    expect(listTime(new Date(2026, 8, 14, 9, 0).toISOString(), now)).toBe('Mon');
    expect(listTime(new Date(2026, 8, 3, 9, 0).toISOString(), now)).toBe('Sep 3');
    expect(listTime(new Date(2025, 11, 30, 9, 0).toISOString(), now)).toBe('Dec 30, 2025');
    expect(listTime(null, now)).toBe('');
  });

  it('divides a thread by day', () => {
    const now = new Date(2026, 8, 17, 11, 0);
    expect(dayDivider(new Date(2026, 8, 17, 7, 0).toISOString(), now)).toBe('Today');
    expect(dayDivider(new Date(2026, 8, 16, 7, 0).toISOString(), now)).toBe('Yesterday');
    expect(dayDivider(new Date(2026, 8, 14, 7, 0).toISOString(), now)).toBe('Monday');
    expect(dayDivider(new Date(2026, 8, 9, 7, 0).toISOString(), now)).toBe(
      'Wednesday, September 9',
    );
    expect(dayDivider(new Date(2025, 8, 9, 7, 0).toISOString(), now)).toBe(
      'Tuesday, September 9, 2025',
    );
  });

  it('says when a held text goes where the business is, in plain spaces', () => {
    // 9:40 PM on Wednesday in Chicago.
    const now = new Date('2026-09-17T02:40:00Z');
    const zone = 'America/Chicago';
    expect(heldWhen('2026-09-17T04:00:00Z', zone, now)).toBe('at 11:00 PM');
    expect(heldWhen('2026-09-17T13:00:00Z', zone, now)).toBe('tomorrow at 8:00 AM');
    expect(heldWhen('2026-09-19T13:00:00Z', zone, now)).toBe('Saturday at 8:00 AM');
    // The same moment for a business in Los Angeles is its own 6:00 AM, whatever zone the phone is in.
    expect(heldWhen('2026-09-17T13:00:00Z', 'America/Los_Angeles', now)).toBe(
      'tomorrow at 6:00 AM',
    );
    // Just after midnight in Chicago, 8:00 AM that morning is today there.
    expect(heldWhen('2026-09-17T13:00:00Z', zone, new Date('2026-09-17T05:10:00Z'))).toBe(
      'at 8:00 AM',
    );
  });

  it('reads snooze times where the business is', () => {
    // 3:10 PM in Chicago on Thursday, September 17.
    const now = new Date('2026-09-17T20:10:00Z');
    expect(zonedWhen(new Date('2026-09-17T21:10:00Z'), TZ, now)).toBe('4:10 PM');
    expect(zonedWhen(new Date('2026-09-18T13:00:00Z'), TZ, now)).toBe('Fri 8:00 AM');
    expect(snoozeOptions(TZ, now).map((o) => [o.key, o.label, o.when])).toEqual([
      ['1h', 'In 1 hour', '4:10 PM'],
      ['3h', 'In 3 hours', '6:10 PM'],
      ['tomorrow', 'Tomorrow morning', 'Fri 8:00 AM'],
      ['next_week', 'Next week', 'Mon 8:00 AM'],
    ]);
  });
});

const row = (over: Partial<RowFacts> = {}): RowFacts => ({
  channel: 'sms',
  counterpartDisplay: '(713) 555-0142',
  status: 'open',
  person: { id: 'p-mike', fullName: 'Mike Johnson' },
  unreadCount: 0,
  lastMessageAt: '2026-09-17T12:30:00.000Z',
  lastPreview: 'Is Marco still coming?',
  lastDirection: 'inbound',
  lastSentBy: null,
  awaitingReplySince: null,
  snoozedUntil: null,
  openLead: null,
  handledBy: 'none',
  teammate: null,
  needsPersonSince: null,
  onSiteNow: false,
  ...over,
});

describe('the list', () => {
  it('labels the boxes with their counts', () => {
    expect(boxLabel('mine', 3)).toBe('Mine · 3');
    expect(boxLabel('unassigned', 2)).toBe('Unassigned · 2');
    expect(boxLabel('all', 9)).toBe('All · 9');
  });

  it('previews the latest message, naming who on the team sent it', () => {
    expect(previewLine(row(), ME)).toBe('Is Marco still coming?');
    const sent = row({
      lastDirection: 'outbound',
      lastPreview: 'On my way.',
      lastSentBy: { id: 'u-marco', fullName: 'Marco Diaz' },
    });
    expect(previewLine(sent, ME)).toBe('Marco: On my way.');
    expect(previewLine({ ...sent, lastSentBy: { id: ME, fullName: 'Dale' } }, ME)).toBe(
      'You: On my way.',
    );
    expect(previewLine(row({ lastMessageAt: null }), ME)).toBe('No messages yet');
  });

  it('shows what needs attention under a row, in order', () => {
    const now = Date.parse('2026-09-17T12:40:00Z');
    const chips = (over: Partial<RowFacts>, draftWaiting = false) =>
      conversationChips(row(over), { waitThreshold: 10, draftWaiting, timeZone: TZ, now }).map(
        (c) => `${c.kind}:${c.label}`,
      );
    expect(chips({ awaitingReplySince: '2026-09-17T12:30:00Z' })).toEqual(['wait:Waiting 10 min']);
    expect(chips({ awaitingReplySince: '2026-09-17T12:35:00Z' })).toEqual([]);
    expect(
      chips(
        {
          handledBy: 'ai',
          teammate: { name: 'Ava' },
          person: null,
          counterpartDisplay: '(713) 555-0168',
        },
        true,
      ),
    ).toEqual(['ai:Ava · draft waiting', 'new_number:New number']);
    expect(
      chips({
        needsPersonSince: '2026-09-17T12:17:00Z',
        awaitingReplySince: '2026-09-17T12:00:00Z',
      }),
    ).toEqual(['needs_person:Needs a person', 'wait:Waiting 23 min']);
    expect(chips({ openLead: { stageName: 'Quoted' } })).toEqual(['stage:Quoted']);
    expect(chips({ status: 'snoozed', snoozedUntil: '2026-09-18T13:00:00Z' })).toEqual([
      'snoozed:Snoozed until Fri 8:00 AM',
    ]);
    expect(chips({ status: 'closed', awaitingReplySince: '2026-09-17T11:00:00Z' })).toEqual([
      'closed:Closed',
    ]);
    // A website chat is never a "new number".
    expect(chips({ channel: 'chat', person: null, onSiteNow: true })).toEqual([
      'on_site:On the site now',
    ]);
    // The viewer's own mail among the team's (M19): marked first, and never offered as a new customer.
    expect(
      chips({
        channel: 'email',
        person: null,
        private: true,
        awaitingReplySince: '2026-09-17T12:00:00Z',
      }),
    ).toEqual(['private:Only you', 'wait:Waiting 40 min']);
  });

  /**
   * The row is the customer now, not the thread (0089), so it has to say when opening it shows one of
   * several conversations — and when a thread that looks like a customer is not linked to them yet.
   */
  it('says when a customer writes on more than one line, and who an unlinked one looks like', () => {
    const now = Date.parse('2026-09-17T12:40:00Z');
    const chips = (over: Partial<RowFacts>) =>
      conversationChips(row(over), { waitThreshold: 10, timeZone: TZ, now }).map(
        (c) => `${c.kind}:${c.label}`,
      );
    const sms = { channel: 'sms' as const };
    const mail = { channel: 'email' as const };
    // One lane is the ordinary case and says nothing: every row would carry the chip otherwise.
    expect(chips({ lanes: [sms] })).toEqual([]);
    expect(chips({ lanes: [] })).toEqual([]);
    // Two of the business's numbers: how many, since naming both would not fit a row.
    expect(chips({ lanes: [sms, sms] })).toEqual(['lanes:2 lines']);
    expect(chips({ lanes: [mail, mail] })).toEqual(['lanes:2 addresses']);
    // Different kinds of conversation: which kinds, which is the more useful answer.
    expect(chips({ lanes: [sms, mail] })).toEqual(['lanes:Text · Email']);
    expect(chips({ lanes: [sms, mail, { channel: 'chat' }] })).toEqual([
      'lanes:Text · Email · Chat',
    ]);
    // Unlinked, and nobody it looks like: what it has always said.
    expect(chips({ person: null, counterpartDisplay: '(713) 555-0168' })).toEqual([
      'new_number:New number',
    ]);
    // Unlinked, and it looks like somebody: offered, never taken.
    expect(
      chips({
        person: null,
        counterpartDisplay: '(713) 555-0168',
        sameAs: { fullName: 'Kim Alvarez' },
      }),
    ).toEqual(['same_as:Same as Kim Alvarez?']);
    // A row already linked never asks: it is that customer, which is the whole difference.
    expect(chips({ sameAs: { fullName: 'Kim Alvarez' } })).toEqual([]);
  });

  it('says why a list is empty', () => {
    expect(inboxEmptyWords('all', 'open', 'duct', 'Ava').title).toBe('Nothing matches “duct”');
    expect(inboxEmptyWords('mine', 'open', '', 'Ava').title).toBe('Nothing waiting on you');
    expect(inboxEmptyWords('ai', 'open', '', 'Ava')).toEqual({
      title: 'Ava isn’t handling anything right now',
      body: 'Conversations Ava answers show here, until someone takes one over.',
    });
    expect(inboxEmptyWords('all', 'snoozed', '', 'Ava').title).toBe('Nothing snoozed');
    expect(inboxEmptyWords('mine', 'open', '', 'Ava', true).title).toBe('Nothing unread');
    // A search still says what it searched for.
    expect(inboxEmptyWords('all', 'open', 'duct', 'Ava', true).title).toBe(
      'Nothing matches “duct”',
    );
  });

  it('picks what the list shows in one place: the statuses, then Archived, Other mail and Spam', () => {
    expect(INBOX_SHOW.map((k) => INBOX_SHOW_LABELS[k])).toEqual([
      'All',
      'Open',
      'Snoozed',
      'Closed',
      'Archived',
      'Other mail',
      'Spam',
    ]);
    expect(inboxShowOf('mine', 'snoozed')).toBe('snoozed');
    expect(inboxShowOf('other', 'open')).toBe('other');
    expect(inboxShowOf('archived', 'open')).toBe('archived');
    // A status keeps the box showing; Archived, Other mail and Spam are boxes of their own, their open ones.
    expect(inboxShowPick('closed', 'mine', 'all')).toEqual({ box: 'mine', status: 'closed' });
    expect(inboxShowPick('spam', 'mine', 'all')).toEqual({ box: 'spam', status: 'open' });
    // Out of one of those, a status goes back to the person's usual box.
    expect(inboxShowPick('open', 'spam', 'mine')).toEqual({ box: 'mine', status: 'open' });
    expect(inboxShowPick('snoozed', 'archived', 'all')).toEqual({ box: 'all', status: 'snoozed' });
    // All is a status choice like the others: it keeps the box, and out of a folder goes back to the usual one.
    expect(inboxShowOf('mine', 'all')).toBe('all');
    expect(inboxShowPick('all', 'mine', 'all')).toEqual({ box: 'mine', status: 'all' });
    expect(inboxShowPick('all', 'other', 'all')).toEqual({ box: 'all', status: 'all' });
    // Each folder says what's in it and how a thread gets out.
    expect(INBOX_SHOW_NOTES.other).toContain('Move to Inbox');
    expect(INBOX_SHOW_NOTES.spam).toContain('Not spam');
    expect(INBOX_SHOW_NOTES.back).toBe('Back to Inbox');
  });

  it('starts on All, and a search on one status shows the other statuses under a line (Chris, 2026-12-02)', () => {
    expect(INBOX_STATUS_HOME).toBe('all');
    expect(INBOX_STATUSES).toEqual(['all', 'open', 'snoozed', 'closed']);
    expect(otherStatuses('open')).toEqual(['snoozed', 'closed']);
    // Only a search, on one status, where statuses apply.
    expect(searchesOtherStatuses('all', 'open', 'Blake')).toBe(true);
    expect(searchesOtherStatuses('mine', 'closed', 'Blake')).toBe(true);
    expect(searchesOtherStatuses('all', 'open', '  ')).toBe(false);
    expect(searchesOtherStatuses('all', 'all', 'Blake')).toBe(false);
    expect(searchesOtherStatuses('archived', 'open', 'Blake')).toBe(false);
    expect(searchesOtherStatuses('other', 'open', 'Blake')).toBe(false);
    expect(searchesOtherStatuses('spam', 'open', 'Blake')).toBe(false);
    expect(OTHER_STATUSES_WORDS.heading('open')).toBe('In Snoozed and Closed');
    expect(OTHER_STATUSES_WORDS.heading('closed')).toBe('In Open and Snoozed');
    expect(OTHER_STATUSES_WORDS.none('open', 'Blake')).toBe('Nothing open matches “Blake”.');
    // An empty All has never had a conversation.
    expect(inboxEmptyWords('all', 'all', '', 'Ava').title).toBe('No conversations yet');
    expect(inboxEmptyWords('mine', 'all', '', 'Ava').title).toBe('Nothing assigned to you yet');
    expect(inboxEmptyWords('all', 'all', 'duct', 'Ava').title).toBe('Nothing matches “duct”');
    expect(inboxEmptyWords('all', 'all', '', 'Ava', false, 'mine').title).toBe(
      'Nothing in your mail',
    );
  });

  it('labels the Unread filter with its count when there is one', () => {
    expect(unreadFilterLabel(1)).toBe('Unread · 1');
    expect(unreadFilterLabel(0)).toBe('Unread · 0');
    expect(unreadFilterLabel(null)).toBe('Unread');
  });
});

const item = (over: Partial<ThreadItemFacts> = {}): ThreadItemFacts => ({
  type: 'message',
  id: 'm1',
  occurredAt: '2026-09-17T12:30:00.000Z',
  direction: 'outbound',
  status: 'delivered',
  channel: 'sms',
  body: 'Marco can be there at 9:00.',
  subject: null,
  fromAddress: null,
  media: [],
  sentBy: { id: 'u-priya', fullName: 'Priya Shah' },
  errorCode: null,
  errorMessage: null,
  durationSeconds: null,
  isVoicemail: false,
  answeredVia: null,
  answeredBy: null,
  scheduledFor: null,
  teammate: null,
  approvedBy: null,
  aiDraftId: null,
  handoffLine: false,
  ...over,
});

describe('a thread', () => {
  it('says where a reply is, and who sent it', () => {
    expect(deliveryWords(deliveryStateOf('queued'))).toBe('Sending…');
    expect(deliveryWords(deliveryStateOf('delivered'))).toBe('Delivered');
    expect(deliveryWords(deliveryStateOf('delivered'), true)).toBe('Seen');
    expect(deliveryWords(deliveryStateOf('undelivered'))).toBe('Not delivered');
    expect(deliveryWords(deliveryStateOf('received'))).toBeNull();
    expect(senderOf(item()).label).toBe('Priya');
    expect(senderOf(item({ sentBy: null })).label).toBe('HandsFreeOS');
    expect(
      senderOf(
        item({
          sentBy: null,
          teammate: { id: 't1', name: 'Ava' },
          approvedBy: { id: 'u-priya', fullName: 'Priya Shah' },
        }),
      ).label,
    ).toBe('Ava (AI) · approved by Priya');
  });

  it('explains a text that didn’t arrive', () => {
    expect(textFailureHelp({ errorCode: '30006', errorMessage: null })).toBe(
      'This number can’t receive texts. It may be a landline.',
    );
    expect(textFailureHelp({ errorCode: null, errorMessage: null })).toBe(
      'The carrier didn’t deliver this text.',
    );
  });

  it('notes a customer texting STOP or START', () => {
    expect(keywordLine({ direction: 'inbound', body: 'STOP' }, 'Mike')).toEqual({
      kind: 'stop',
      text: 'Mike opted out of texts',
    });
    expect(keywordLine({ direction: 'inbound', body: 'start' }, null)?.text).toBe(
      'This number opted back in to texts',
    );
    expect(keywordLine({ direction: 'outbound', body: 'STOP' }, 'Mike')).toBeNull();
  });

  it('says when a held text goes, on the business’s clock', () => {
    const now = new Date('2026-09-17T02:40:00Z');
    expect(
      heldLine(
        { sentBy: { id: ME, fullName: 'Dale Porter' } },
        '2026-09-17T13:00:00Z',
        'America/Chicago',
        now,
      ),
    ).toBe('Dale · Sends tomorrow at 8:00 AM, when quiet hours end');
  });

  it('words an email’s state', () => {
    expect(emailStatusLine({ status: 'bounced', errorMessage: null })).toEqual({
      bad: true,
      text: 'Bounced: it could not be delivered',
    });
    expect(emailStatusLine({ status: 'complained', errorMessage: null }).text).toBe(
      'Marked as spam',
    );
    expect(emailStatusLine({ status: 'sent', errorMessage: null })).toEqual({
      bad: false,
      text: 'Sent',
    });
  });

  it('words calls and voicemails, a call through someone’s cell included', () => {
    const call = (over: Partial<ThreadItemFacts>) =>
      callCardWords(item({ type: 'call', channel: null, body: null, sentBy: null, ...over }));
    expect(call({ isVoicemail: true, direction: 'inbound' })).toMatchObject({
      kind: 'voicemail',
      title: 'Missed call · left a voicemail',
    });
    expect(call({ direction: 'inbound', status: 'no_answer' })).toMatchObject({
      title: 'Missed call',
      icon: 'missed',
      tone: 'warning',
      length: null,
    });
    expect(
      call({
        direction: 'outbound',
        status: 'completed',
        answeredVia: 'bridge',
        durationSeconds: 134,
        sentBy: { id: ME, fullName: 'Dale Porter' },
      }),
    ).toMatchObject({
      title: 'Dale called',
      detail: 'from their cell, showing the business number',
      icon: 'outgoing',
      length: '2:14',
    });
    expect(
      call({
        direction: 'inbound',
        status: 'completed',
        answeredVia: 'forwarding',
        durationSeconds: 7,
      }),
    ).toMatchObject({
      title: 'Incoming call',
      detail: 'answered on a forwarding phone',
      length: '0:07',
    });
    expect(call({ direction: 'outbound', status: 'ringing' })).toMatchObject({
      title: 'Calling…',
      detail: 'ringing',
      live: true,
    });
  });

  /**
   * A voicemail whose audio never reached storage is the thing the business actually hit: the recording and the
   * words fail separately now that the words come from the carrier's copy, so the card has to be able to say
   * "here is what they said, and here is why you can't hear it".
   */
  it('says which of the recording and the words is missing', () => {
    const vm = (over: Partial<ThreadItemFacts>) =>
      callCardWords(
        item({
          type: 'call',
          channel: null,
          body: null,
          sentBy: null,
          isVoicemail: true,
          direction: 'inbound',
          ...over,
        }),
      ).note;
    expect(vm({ hasRecording: true, transcript: 'Hi, it’s Mike.' })).toBeNull();
    expect(vm({ hasRecording: true, transcript: null, transcriptStatus: 'pending' })).toBe(
      THREAD_WORDS.transcribing,
    );
    expect(vm({ hasRecording: true, transcript: null, transcriptStatus: 'failed' })).toBe(
      THREAD_WORDS.noWords,
    );
    expect(
      vm({ hasRecording: false, transcript: 'Hi, it’s Mike.', transcriptStatus: 'completed' }),
    ).toBe(THREAD_WORDS.wordsOnly);
    expect(vm({ hasRecording: false, transcript: null, transcriptStatus: 'pending' })).toBe(
      THREAD_WORDS.transcribing,
    );
    expect(vm({ hasRecording: false, transcript: null, transcriptStatus: 'failed' })).toBe(
      THREAD_WORDS.noWordsNoRecording,
    );
    expect(vm({ hasRecording: false, transcript: null, transcriptStatus: 'completed' })).toBe(
      THREAD_WORDS.noRecording,
    );
  });
});

const draft = (over: Partial<DraftFacts> = {}): DraftFacts => ({
  kind: 'reply',
  channel: 'sms',
  teammate: { id: 't1', name: 'Ava' },
  person: { fullName: 'Mike Johnson' },
  preview: {
    message: { body: 'Thursday works. I have 1:00 PM or 3:00 PM.' },
    actions: [],
    discount: null,
  },
  ...over,
});

describe('the AI teammate', () => {
  it('names what it sent and why it handed a conversation over', () => {
    expect(
      teammateLabel({
        teammate: { id: 't1', name: 'Ava' },
        approvedBy: null,
        draftId: null,
        handoffLine: true,
      }),
    ).toBe('Ava (AI) · hand-off message');
    expect(handoffWhy('cant_answer', 'Ava')).toBe('Ava couldn’t answer it from your Knowledge');
    expect(handoffWhy(null, 'Ava')).toBeNull();
    expect(
      handlingView({
        handledBy: 'ai',
        teammate: null,
        needsPersonSince: '2026-09-17T12:00:00Z',
        handoffReason: null,
        handoffNote: null,
        takenOverBy: null,
      }),
    ).toBe('needs_person');
    expect(
      handedLine('Ava', null, ME, '2026-09-17T20:10:00Z', TZ, new Date('2026-09-17T21:00:00Z')),
    ).toBe('Ava handed this to a person at 3:10 PM.');
    expect(takeOverToast('Ava', false)).toBe(
      'They’re in your hands. Ava stays quiet with them everywhere until you hand them back.',
    );
    expect(handBackQuestion('Ava', 'Mike').title).toBe('Hand Mike back to Ava?');
    expect(handoverNote('ai', 'Ava')).toBe(
      'Sending puts them in your hands. Ava stays quiet with them everywhere until someone hands them back.',
    );
    expect(handoverNote('person', 'Ava')).toBeNull();
  });

  it('words a draft and what deciding it did', () => {
    expect(draftTitle(draft())).toBe('Ava’s reply to Mike Johnson');
    const booking = draft({
      preview: {
        message: { body: 'See you Thursday.' },
        actions: [
          {
            kind: 'book',
            startsAt: '2026-09-24T14:00:00Z',
            summary: 'Book Thu, Sep 24 at 9:00 AM on AC tune-up',
          },
        ],
        discount: null,
      },
    });
    expect(draftTitle(booking)).toBe('Ava’s reply to Mike Johnson, with a booking');
    expect(draftShort(booking)).toBe('Ava’s reply and a booking for Thu, Sep 24 at 9:00 AM');
    expect(draftActionLine(booking.preview.actions[0]!)).toBe(
      'Will book Thu, Sep 24 at 9:00 AM on AC tune-up',
    );
    expect(
      draftTitle(
        draft({
          kind: 'approval',
          preview: { message: null, actions: [], discount: { percent: 10, reason: 'loyal' } },
        }),
      ),
    ).toBe('Ava asks to offer Mike Johnson 10% off');
    expect(expiresLine('2026-09-17T17:36:00Z', TZ, Date.parse('2026-09-17T17:00:00Z'))).toBe(
      'Expires 12:36 PM',
    );
    expect(expiresLine('2026-09-17T17:36:00Z', TZ, Date.parse('2026-09-17T18:00:00Z'))).toBe(
      'Expired',
    );
    expect(decideRefusal('draft_decided', 'Mike', 'Ava')).toBe(
      'Someone already decided this draft.',
    );
    expect(progressShort({ status: 'training', approvedCount: 17, approvalsNeeded: 20 })).toBe(
      '17 of 20 approved',
    );
    expect(
      approvedToast(
        booking,
        { status: 'training', approvedCount: 18, approvalsNeeded: 20, becameAutomatic: false },
        false,
        'Mike',
      ),
    ).toBe('Approved. Ava makes the change and texts Mike now. 18 of 20 approved.');
    expect(
      approvedToast(
        draft(),
        { status: 'training', approvedCount: 20, approvalsNeeded: 20, becameAutomatic: true },
        true,
        'Mike',
      ),
    ).toBe('Approved. That’s 20: Ava replies on its own from now on.');
  });

  it('words what it asks for with an add-on, and a reply an add-on’s check held (round seven)', () => {
    const ask = draft({
      kind: 'ask',
      preview: {
        message: { body: '412 Oak St is on your list now.' },
        actions: [],
        discount: null,
        ask: { addonName: 'Real Estate Agent', summary: 'Add 412 Oak St to Dana’s homes' },
      },
    });
    expect(draftTitle(ask)).toBe('Ava asks: Add 412 Oak St to Dana’s homes');
    expect(draftShort(ask)).toBe('Ava asks: Add 412 Oak St to Dana’s homes');
    const progress = {
      status: 'training',
      approvedCount: 3,
      approvalsNeeded: 20,
      becameAutomatic: false,
    } as const;
    expect(approvedToast(ask, progress, false, 'Dana')).toBe(
      'Done, as you. Ava lets Dana know now.',
    );
    expect(
      approvedToast(
        { ...ask, preview: { ...ask.preview, message: null } },
        progress,
        false,
        'Dana',
      ),
    ).toBe('Done, as you. Nothing was sent.');
    expect(rejectedToast(ask, 'Dana')).toBe('Rejected. Nothing changed, and nothing went to Dana.');
    expect(decideRefusal('not_on_record', 'Dana', 'Ava')).toMatch(
      /^Only someone who works the record/,
    );
    expect(DRAFT_WORDS.askFrom('Ava', 'Real Estate Agent')).toBe('Ava asks · Real Estate Agent');
    expect(DRAFT_WORDS.askThen('Dana', '412 Oak St is on your list now.')).toBe(
      'Approving does it as you, then Dana gets: “412 Oak St is on your list now.”',
    );
    expect(DRAFT_WORDS.askThen('Dana', null)).toBe('Approving does it as you. Nothing is sent.');
    expect(DRAFT_WORDS.askWho('Dana’s home search')).toBe(
      'Only people on Dana’s home search can decide it.',
    );
    expect(DRAFT_WORDS.askWho(null)).toBe(
      'Only someone who works the record it’s about can decide it.',
    );
    const held = draft({
      preview: {
        message: { body: 'It’s a quiet street with good schools.' },
        actions: [],
        discount: null,
        flags: [{ addonName: 'Real Estate Agent', message: 'Fair housing: “good schools”.' }],
      },
    });
    expect(draftShort(held)).toBe('Ava’s reply, held for you');
    expect(DRAFT_WORDS.heldWhy('Ava')).toBe('Ava answers on its own, but this reply waits for you');
  });
});

describe('the composer', () => {
  it('works out whether a text can go from what the phone knows', () => {
    const base = { hasActiveNumber: true, optedOut: false, personSmsConsent: 'unknown' };
    expect(canTextOf({ ...base, channel: 'sms' })).toEqual({ ok: true, reason: null });
    expect(canTextOf({ ...base, channel: 'email' }).reason).toBe('email_channel');
    expect(canTextOf({ ...base, channel: 'sms', hasActiveNumber: false }).reason).toBe('no_number');
    expect(canTextOf({ ...base, channel: 'sms', optedOut: true }).reason).toBe('opted_out');
    expect(canTextOf({ ...base, channel: 'sms', personSmsConsent: 'opted_out' }).reason).toBe(
      'opted_out',
    );
    expect(
      crossChannelCanText('email', { ok: false, reason: 'email_channel' }, '', '(713) 555-0100')
        .reason,
    ).toBe('no_phone');
  });

  it('says why the box is off, and what it says then', () => {
    const optedOut = textNote('opted_out', { firstName: 'Mike', offerEmail: true })!;
    expect(optedOut.parts).toEqual([
      'Texting is off for Mike. They can text ',
      { strong: 'START' },
      ' to turn it back on.',
    ]);
    expect(optedOut.placeholder).toBe('You can’t text Mike right now');
    expect(optedOut.action).toEqual({ kind: 'email', label: 'Email' });
    expect(
      textNote('not_ready', { firstName: null, inReviewSince: 'Sep 3', tollFree: false })!.parts,
    ).toEqual([
      'Texting turns on when the carriers approve your registration. In review since Sep 3, usually 1 to 3 weeks. Calls already work.',
    ]);
    expect(
      emailNote(
        { ok: false, reason: 'suppressed' },
        {
          to: 'mike@example.com',
          suppressedReason: 'bounce',
          firstName: 'Mike',
          canEditPerson: true,
        },
      ),
    ).toMatchObject({
      parts: [
        { strong: 'mike@example.com' },
        ' bounced, so we stopped sending to it. Fix the address on Mike’s record and send again.',
      ],
      action: { kind: 'edit_person', label: 'Edit Mike’s details' },
    });
    expect(
      composerPlaceholder({
        mode: 'sms',
        off: false,
        note: null,
        firstName: 'Maria',
        phoneDisplay: '',
        compact: true,
      }),
    ).toBe('Text Maria…');
    expect(
      composerPlaceholder({
        mode: 'email',
        off: false,
        note: null,
        firstName: 'Maria',
        phoneDisplay: '',
        compact: true,
      }),
    ).toBe('Reply by email…');
    // A client's portal: the web's box, the phone's rounded one, and the line under the phone's (board 92).
    const portal = { mode: 'portal' as const, off: false, note: null, phoneDisplay: '' };
    expect(composerPlaceholder({ ...portal, firstName: 'Ann', compact: false })).toBe(
      'Write to Ann in their portal…',
    );
    expect(composerPlaceholder({ ...portal, firstName: 'Ann', compact: true })).toBe(
      'Reply in Ann’s portal…',
    );
    expect(composerPlaceholder({ ...portal, firstName: null, compact: true })).toBe(
      'Reply in their portal…',
    );
    expect(portalReplyLine('Ann')).toBe(
      'Replies go back to the portal, where Ann wrote. Not by text.',
    );
    expect(portalReplyLine(null)).toBe(
      'Replies go back to the portal, where they wrote. Not by text.',
    );
    expect(PENDING_REPLY_WORDS.stillSendBody('reply')).toBe(
      'A reply that waits more than 30 minutes checks with you first.',
    );
    expect(PENDING_REPLY_WORDS.stillSendBody('email')).toBe(
      'An email that waits more than 30 minutes checks with you first.',
    );
  });

  it('counts a text’s length and asks about quiet hours', () => {
    expect(segmentCounterLabel('')).toBe('160 characters per text');
    expect(segmentCounterLabel('Hi Mike')).toBe('7 / 160 · 1 text');
    expect(segmentCounterLabel('Hi', 2)).toBe('2 photos · 1 picture message');
    const q = { quiet: true, localTime: '21:40', endsAt: '08:00' };
    expect(quietStrip(q)).toBe('Quiet hours until 8:00 AM');
    expect(quietQuestion(q, 'Maria')).toMatchObject({
      title: 'It’s 9:40 PM, inside quiet hours',
      body: 'Send this text to Maria now, or at 8:00 AM when quiet hours end?',
      later: 'Send at 8:00 AM',
    });
    // Held, the toast says the time the question offered, read where the business is.
    expect(
      SENT_WORDS.held(
        'Maria',
        '2026-09-17T13:00:00Z',
        'America/Chicago',
        new Date('2026-09-17T02:40:00Z'),
      ),
    ).toBe(
      'Held. It goes to Maria tomorrow at 8:00 AM, when quiet hours end. You can cancel it in the thread.',
    );
  });
});

describe('a conversation', () => {
  const c = {
    channel: 'sms' as const,
    counterpart: '+17135550168',
    counterpartDisplay: '(713) 555-0168',
  };
  it('says who and how under the name, and what each banner says', () => {
    expect(threadChannelLine(c, null)).toBe('Texts · not in Contacts yet');
    expect(threadChannelLine(c, { phone: '(713) 555-0142' })).toBe('(713) 555-0142 · Texts');
    expect(
      threadChannelLine({ ...c, channel: 'email', counterpart: 'mike@example.com' }, null),
    ).toBe('mike@example.com · Email');
    // A client's portal thread: the web's words, and the phone's header (board 92).
    const portal = {
      channel: 'portal' as const,
      counterpart: 'portal:p-ann:deal-1',
      counterpartDisplay: 'Ann Smith',
      record: { name: 'Smith purchase' },
    };
    expect(threadChannelLine(portal, null)).toBe('Client portal · Smith purchase');
    expect(threadChannelLine(portal, null, { compact: true })).toBe('Portal · Smith purchase');
    expect(threadChannelLine({ ...portal, record: null }, null, { compact: true })).toBe('Portal');
    expect(notCustomerBanner('(713) 555-0168', 'sms').parts).toEqual([
      { strong: '(713) 555-0168 isn’t a customer yet.' },
      ' Add them, or link the number to someone you already have.',
    ]);
    expect(
      snoozedBanner('2026-09-18T13:00:00Z', 'Mike', TZ, new Date('2026-09-17T20:00:00Z')).parts,
    ).toEqual([
      'Snoozed until ',
      { strong: 'Fri 8:00 AM' },
      '. It comes back sooner if Mike writes again.',
    ]);
    expect(closedBanner('Mike').text).toBe('Closed. A new message from Mike opens it again.');
    expect(CONVERSATION_DONE.assigned('u-marco', ME, 'Marco Diaz')).toBe('Assigned to Marco');
    expect(CONVERSATION_DONE.assigned(ME, ME)).toBe('Assigned to you');
    expect(CONVERSATION_DONE.assigned(null, ME)).toBe('Unassigned');
  });
});

describe('New message', () => {
  it('goes to their main number or email, as their conversation is kept', () => {
    expect(composeTargets({ phoneE164: '+17135550142', email: ' Mike@Example.com ' })).toEqual({
      sms: '+17135550142',
      email: 'mike@example.com',
    });
    expect(composeTargets({ phoneE164: null, email: '' })).toEqual({ sms: null, email: null });
  });

  it('starts on a text when they have a number, else an email', () => {
    expect(composeDefault({ phoneE164: '+17135550142', email: 'mike@example.com' })).toBe('sms');
    expect(composeDefault({ phoneE164: null, email: 'mike@example.com' })).toBe('email');
    // Nothing to reach them by: the text choice, which says what to add.
    expect(composeDefault({ phoneE164: null, email: null })).toBe('sms');
  });

  it('says what’s missing and where to add it, by name', () => {
    expect(composeMissing('sms', 'Mike Johnson')).toBe(
      'Mike Johnson has no mobile number yet. Add one to their details to text them.',
    );
    expect(composeMissing('email', '')).toBe(
      'This customer has no email address yet. Add one to their details to email them.',
    );
    expect(COMPOSE_WORDS.needsSignal('Mike Johnson')).toContain('Try again when you have signal.');
    expect(COMPOSE_WORDS.channel).toEqual({ sms: 'Text', email: 'Email' });
  });
  it('offers an email from the addresses that can send, the person’s own marked (2026-12-02)', () => {
    expect(
      composeFromChoices([
        { id: 'team', address: 'office@lonestarhvac.com', usable: true, mine: false },
        { id: 'new', address: 'sales@new-domain.com', usable: false, mine: false },
        { id: 'own', address: 'chris@lonestarhvac.com', usable: true, mine: true, moves: true },
        // An API from before it said whose is whose.
        { id: 'old', address: 'help@lonestarhvac.com', usable: true },
      ]),
    ).toEqual([
      {
        id: 'team',
        address: 'office@lonestarhvac.com',
        label: 'office@lonestarhvac.com',
        mine: false,
        moves: false,
      },
      {
        id: 'own',
        address: 'chris@lonestarhvac.com',
        label: 'chris@lonestarhvac.com (yours)',
        mine: true,
        moves: true,
      },
      {
        id: 'old',
        address: 'help@lonestarhvac.com',
        label: 'help@lonestarhvac.com',
        mine: false,
        moves: false,
      },
    ]);
    expect(COMPOSE_WORDS.fromOwn).toContain('only you see');
    // In a team conversation's box (2 Dec: "still can't send this email as chris@…"): it goes in their own.
    expect(COMPOSE_WORDS.fromOwnMoves('Blake')).toBe(
      'Your own address, so this goes in your own conversation with Blake. Only you see it and the replies.',
    );
    expect(COMPOSE_WORDS.sentFromOwn('Blake')).toBe(
      'Sent from your own address. It’s in your own conversation with Blake.',
    );
  });

  it('names the address to start from only when it was changed, or is their own', () => {
    const team = { id: 'team', mine: false };
    expect(composeFromPick(team, 'team')).toBeNull();
    expect(composeFromPick({ id: 'office', mine: false }, 'team')).toBe('office');
    expect(composeFromPick({ id: 'own', mine: true }, 'own')).toBe('own');
    expect(composeFromPick(null, 'team')).toBeNull();
  });
});
