/**
 * Blake's email asks on the phone (a customer, 1 Dec 2026; the owner, 2 Dec: "are all these new changes also getting
 * applied to the phone app as well?" "yes"), worked out from the phone's own copy: folders "Like Gmail", the address
 * filter, `**bold**` in an email's words, the signature a sent email went with, and Send later's day and time.
 */
import { describe, expect, it } from 'vitest';
import {
  ADDRESS_MENU_WORDS,
  boldRuns,
  conversationOf,
  folderCountsOf,
  inboxCounts,
  inInbox,
  messageItemOf,
  pickedSendTime,
  sendTimeLabels,
  stepSendTime,
  type ConversationListRow,
  type MessageThreadRow,
} from '../src/index';

const ME = 'u-blake';

const conv = (over: Partial<ConversationListRow> = {}): ConversationListRow => ({
  id: 'c-ana',
  channel: 'email',
  counterpart: 'ana@example.com',
  status: 'open',
  person_id: 'p-ana',
  first_name: 'Ana',
  last_name: 'Lee',
  assignee_user_id: null,
  assignee_name: null,
  unread_count: 1,
  last_message_at: '2026-12-01T15:00:00.000Z',
  last_preview: 'Any news on the kitchen?',
  last_direction: 'inbound',
  last_sender_id: null,
  last_sender_name: null,
  awaiting_reply_since: null,
  snoozed_until: null,
  created_at: '2026-11-01T10:00:00Z',
  handled_by: 'none',
  ai_teammate_id: null,
  teammate_name: null,
  needs_person_since: null,
  handoff_reason: null,
  handoff_note: null,
  taken_over_by: null,
  taken_over_name: null,
  line_address: 'Office@BurroughsRemodel.com',
  folder: 'inbox',
  private_to: null,
  ...over,
});

const open = { box: 'all', status: 'open' } as const;

describe('folders on the phone', () => {
  const filed = conversationOf(
    conv({
      mail_folder_id: 'f-clients',
      mail_folder_name: 'Clients',
      filed_at: '2026-12-02T01:00:00Z',
    }),
  );
  const backInInbox = conversationOf(
    conv({
      id: 'c-ben',
      person_id: 'p-ben',
      status: 'closed',
      unread_count: 0,
      mail_folder_id: 'f-clients',
      mail_folder_name: 'Clients',
      filed_at: null,
    }),
  );

  it('reads the folder off the copy, and whether it is out of the Inbox', () => {
    expect(filed).toMatchObject({ mailFolder: { id: 'f-clients', name: 'Clients' }, filed: true });
    expect(backInInbox).toMatchObject({ mailFolder: { id: 'f-clients' }, filed: false });
  });

  it('keeps one moved into a folder out of every box, and out of the counts', () => {
    expect(inInbox(filed, open, ME)).toBe(false);
    expect(inInbox(filed, { box: 'all', status: 'all' }, ME)).toBe(false);
    expect(inboxCounts([filed], ME, 10, Date.parse('2026-12-02T02:00:00Z'), false).open.all).toBe(
      0,
    );
  });

  it('lists everything in a folder, whatever its status', () => {
    const folder = { ...open, folderId: 'f-clients' };
    expect(inInbox(filed, folder, ME)).toBe(true);
    expect(inInbox(backInInbox, folder, ME)).toBe(true);
    expect(inInbox(filed, { ...open, folderId: 'f-other' }, ME)).toBe(false);
  });

  it('counts customers in each folder, and those with something unread', () => {
    expect(
      folderCountsOf(
        [
          { id: 'f-clients', name: 'Clients' },
          { id: 'f-quotes', name: 'Quotes' },
        ],
        [filed, backInInbox],
        ME,
      ),
    ).toEqual([
      { id: 'f-clients', name: 'Clients', count: 2, unread: 1 },
      { id: 'f-quotes', name: 'Quotes', count: 0, unread: 0 },
    ]);
  });
});

describe('the address filter on the phone', () => {
  it('shows only email to the picked address, whatever its case', () => {
    const office = conversationOf(conv());
    const text = conversationOf(conv({ id: 'c-sms', channel: 'sms', line_address: null }));
    expect(inInbox(office, { ...open, address: 'office@burroughsremodel.com' }, ME)).toBe(true);
    expect(inInbox(office, { ...open, address: 'blake@burroughsremodel.com' }, ME)).toBe(false);
    expect(inInbox(text, { ...open, address: 'office@burroughsremodel.com' }, ME)).toBe(false);
  });

  it('says when nothing has come to the picked address, rather than "No conversations yet"', () => {
    // The owner, 2 Dec 2026: office@ picked, nothing to it yet, and the list said no conversations at all.
    const words = ADDRESS_MENU_WORDS.empty('office@burroughs.digital');
    expect(words.title).toBe('No email to office@burroughs.digital yet');
    expect(words.body).toContain('Settings → Email');
    expect(ADDRESS_MENU_WORDS.showAll).toBe('Show all addresses');
  });
});

describe('an email’s words on the phone', () => {
  it('draws **bold** stars as bold, and leaves a lone star as typed', () => {
    expect(boldRuns('**Monthly cost.** $400, or 2 * 200.')).toEqual([
      { text: 'Monthly cost.', bold: true },
      { text: ' $400, or 2 * 200.', bold: false },
    ]);
    expect(boldRuns('No stars here')).toEqual([{ text: 'No stars here', bold: false }]);
  });

  it('shows the signature a sent email went with', () => {
    const row: MessageThreadRow = {
      id: 'm1',
      conversation_id: 'c-ana',
      channel: 'email',
      direction: 'outbound',
      status: 'delivered',
      from_address: 'office@burroughsremodel.com',
      to_addresses: '["ana@example.com"]',
      cc_addresses: null,
      subject: 'Your kitchen',
      body_text: 'Here’s the plan.',
      media: null,
      error_code: null,
      error_message: null,
      sent_by: ME,
      sent_by_name: 'Blake Burroughs',
      sent_by_teammate_id: null,
      approved_by: null,
      client_id: null,
      occurred_at: '2026-12-01T16:00:00Z',
      delivered_at: '2026-12-01T16:00:02Z',
      signature: JSON.stringify({ text: 'Blake Burroughs\nBurroughs Remodel', html: '<p>…</p>' }),
    };
    expect(messageItemOf(row).signature).toEqual({
      text: 'Blake Burroughs\nBurroughs Remodel',
      html: '<p>…</p>',
    });
    expect(messageItemOf({ ...row, signature: null }).signature).toBeNull();
  });
});

describe('Send later’s day and time on the phone', () => {
  it('steps the day and the clock, turning the day over at midnight', () => {
    const pick = { date: '2026-12-02', time: '23:30' };
    expect(stepSendTime(pick, { minutes: 30 })).toEqual({ date: '2026-12-03', time: '00:00' });
    expect(stepSendTime(pick, { days: -1 })).toEqual({ date: '2026-12-01', time: '23:30' });
    expect(sendTimeLabels({ date: '2026-12-03', time: '08:30' })).toEqual({
      day: 'Thu, Dec 3',
      time: '8:30 AM',
    });
  });

  it('takes the picked time on the business’s clock, and refuses one gone', () => {
    const now = new Date('2026-12-02T07:00:00Z'); // 1 AM in Chicago
    const at = pickedSendTime('2026-12-02', '08:00', 'America/Chicago', now);
    expect(at).toEqual({ ok: true, at: new Date('2026-12-02T14:00:00Z') });
    expect(pickedSendTime('2026-12-01', '08:00', 'America/Chicago', now).ok).toBe(false);
  });
});
