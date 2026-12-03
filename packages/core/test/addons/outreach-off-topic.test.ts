/**
 * No comments on sports or politics, nor on a business word in another sense (docs/outreach.md, decision 199, the
 * owner on a Threads reply about a football game queued for a comment about leads: "this was a political post/comment
 * not a business post"). Pure: no database.
 */
import { describe, expect, it } from 'vitest';
import { blankPlaybook } from '../../src/addons/outreach/playbooks';
import {
  offTopic,
  POST_CHECK_SYSTEM,
  postLook,
  type PostLookPlaybook,
} from '../../src/addons/outreach/posts';

const crm: PostLookPlaybook = {
  id: 'pb-1',
  name: 'CRM demos',
  details: {
    ...blankPlaybook(),
    signs: ['Posts about leads, missed calls, follow-ups or scheduling'],
    threadsSearches: ['losing leads', 'lead follow up'],
    keywords: ['CRM', 'HubSpot'],
  },
};

describe('a post about sports or politics (decision 199)', () => {
  it('is told by words that plainly say so', () => {
    expect(offTopic('To be fair, we’ve been losing 4th qtr leads for the past 3 seasons 🫠')).toBe(
      'sports',
    );
    expect(offTopic('Blew a fourth quarter lead again, unreal')).toBe('sports');
    expect(offTopic('Who else is watching the NFL playoffs tonight?')).toBe('sports');
    expect(offTopic('Trump and his gigantic wagon greets Ravens players')).toBe('politics');
    expect(offTopic('Republicans and Democrats both lost this election')).toBe('politics');
  });

  it('isn’t, for a business post that shares a word with them', () => {
    for (const text of [
      'Slow season is when we lose the most leads. How do you follow up in winter?',
      'Our 4th quarter sales always dip. Anyone use a CRM to keep leads warm?',
      'Quality trumps price every time with our customers.',
      'Just listed on the MLS! Open house on Congress Ave this Saturday.',
      'Which CRM do you all use for a small cleaning company? My team keeps missing calls.',
    ])
      expect(offTopic(text), text).toBeNull();
  });

  it('isn’t kept for the AI’s check, though it was found with a playbook’s own phrase', () => {
    const look = postLook(
      [crm],
      'To be fair, we’ve been losing 4th qtr leads for the past 3 seasons 🫠',
      { platform: 'threads', words: 'losing leads' },
    );
    expect(look).toMatchObject({ worth: false, playbookId: null, reasons: ['About sports'] });
    // A post asking for what the business offers still is.
    expect(
      postLook([crm], 'We keep losing leads after hours. Which CRM do you use?', {
        platform: 'threads',
        words: 'losing leads',
      }),
    ).toMatchObject({ worth: true, playbookId: 'pb-1' });
  });

  it('the AI’s check reads a word in the sense the writer means, and a why that says skip isn’t good', () => {
    expect(POST_CHECK_SYSTEM).toContain('Read every word in the sense the writer means it.');
    expect(POST_CHECK_SYSTEM).toContain('losing 4th qtr leads');
    expect(POST_CHECK_SYSTEM).toContain(
      'A post about sports, politics, an election or a public figure is never good',
    );
    expect(POST_CHECK_SYSTEM).toContain('When the why says to skip the post');
  });
});
