/**
 * The AI's words for finding people by topic (src/addons/outreach/topics.ts, decision 92): which lists it writes for
 * a playbook, what the screens say under each list of it, what it's asked, and what of its answer is kept. Pure: no
 * database.
 */
import { describe, expect, it } from 'vitest';
import {
  blankPlaybook,
  WORDS_PLATFORM_KEYS,
  type PlaybookDetails,
} from '../../src/addons/outreach/playbooks';
import {
  anyWordsDue,
  checkedFindWords,
  cleanFindWords,
  cleanKeywords,
  FIND_WORDS_ASK,
  findWordsPrompt,
  wordsDue,
} from '../../src/addons/outreach/topics';
import { findWordsHint, OUTREACH_WORDS as W } from '../../src/addons/outreach/words';

const playbook = (over: Partial<PlaybookDetails> = {}): PlaybookDetails => ({
  ...blankPlaybook(),
  niche: 'Roofers in Austin',
  ...over,
});

describe('the lists the AI writes', () => {
  it('are a customers’ playbook’s empty lists on its networks, with works online while nobody has said', () => {
    expect(wordsDue(playbook())).toEqual({
      networks: ['facebook', 'instagram', 'linkedin', 'alignable', 'threads', 'x'],
      keywords: true,
      askOnline: true,
    });
    expect(wordsDue(playbook({ platforms: ['facebook', 'linkedin'] }))).toEqual({
      networks: ['facebook', 'linkedin'],
      keywords: true,
      askOnline: true,
    });
    // Facebook's own phrases for its post search (data version 9, decision 141).
    expect(wordsDue(playbook({ platforms: ['facebook'] }))).toEqual({
      networks: ['facebook'],
      keywords: true,
      askOnline: true,
    });
    // The keywords (decision 198) are only for a network with a post search.
    expect(wordsDue(playbook({ platforms: ['instagram', 'alignable'] })).keywords).toBe(false);
    expect(wordsDue(playbook({ worksOnline: false })).askOnline).toBe(false);
  });

  it('leave out the person’s own words, a list the AI wrote and the person emptied, partner playbooks, and a playbook that doesn’t say who it’s for', () => {
    expect(
      wordsDue(
        playbook({
          facebookSearches: ['slow season'],
          hashtags: ['austinroofing'],
          wordsWritten: ['linkedin'],
        }),
      ).networks,
    ).toEqual(['alignable', 'threads', 'x']);
    expect(wordsDue(playbook({ goal: 'partner' }))).toEqual({
      networks: [],
      keywords: false,
      askOnline: false,
    });
    // Nothing to write from yet: it waits for who it's for.
    expect(wordsDue(playbook({ niche: null }))).toEqual({
      networks: [],
      keywords: false,
      askOnline: false,
    });
    expect(wordsDue(playbook({ niche: null, problem: 'Missed calls' })).networks).toHaveLength(6);
  });

  it('write the keywords once: never over the person’s, and never again once they emptied them (decision 198)', () => {
    expect(wordsDue(playbook({ keywords: ['HubSpot'] })).keywords).toBe(false);
    expect(wordsDue(playbook({ keywords: [], keywordsWritten: true })).keywords).toBe(false);
    // Only the keywords left to write: the AI still writes them, whatever the networks' own lists.
    const due = wordsDue(playbook({ wordsWritten: [...WORDS_PLATFORM_KEYS], worksOnline: true }));
    expect(due).toEqual({ networks: [], keywords: true, askOnline: false });
    expect(anyWordsDue(due)).toBe(true);
    expect(anyWordsDue({ networks: [], keywords: false, askOnline: false })).toBe(false);
  });

  it('leave out a network nobody in the business works', () => {
    expect(wordsDue(playbook(), ['linkedin'])).toEqual({
      networks: ['linkedin'],
      keywords: true,
      askOnline: true,
    });
    expect(wordsDue(playbook(), ['instagram']).keywords).toBe(false);
    // Nobody works any of them: nothing to write, and nothing to ask.
    expect(wordsDue(playbook(), [])).toEqual({ networks: [], keywords: false, askOnline: false });
  });

  it('are said under each list as they are, on the web and the phone', () => {
    // Empty and not written: the AI fills it while it stays empty.
    expect(findWordsHint(playbook(), 'instagram')).toBe(
      'While this list is empty, the AI writes it once around your topic: the problem you solve and running that kind of business. Any words you add are used instead.',
    );
    // The person's own words: the AI never adds to them, so the hint never says it writes them.
    const own = playbook({ hashtags: ['roofleak'] });
    expect(findWordsHint(own, 'instagram')).toBe(
      'These are your own words, so the AI won’t add to them. Empty the list and it writes its own.',
    );
    // What the AI wrote, and a list it wrote that the person emptied.
    const written = playbook({ postSearches: ['missed calls'], wordsWritten: ['linkedin'] });
    expect(findWordsHint(written, 'linkedin')).toBe(W.findWords.written(5));
    expect(findWordsHint({ ...written, postSearches: [] }, 'linkedin')).toBe(
      'LinkedIn won’t search posts for this playbook.',
    );
    // The hint says the AI writes a list exactly when it would.
    for (const details of [playbook(), own, written, { ...written, postSearches: [] }])
      for (const p of WORDS_PLATFORM_KEYS)
        expect(findWordsHint(details, p) === W.findWords.notYet).toBe(
          wordsDue(details).networks.includes(p),
        );
  });
});

describe('the ask', () => {
  it('names only the lists due, and ends with the ask', () => {
    const prompt = findWordsPrompt({
      business: 'Harbor <Lane> Answering',
      offer: null,
      playbook: {
        name: 'Austin roofers',
        niche: 'Roofers in Austin',
        audience: 'Roofing companies with 2 to 3 crews',
        problem: 'Missed calls while on a roof',
        offer: null,
        area: 'Austin, TX',
        worksOnline: null,
        signs: ['Posts about storm season'],
        groupWords: ['roofing'],
      },
      due: { networks: ['instagram', 'alignable'], keywords: false, askOnline: true },
    });
    expect(prompt.endsWith(FIND_WORDS_ASK)).toBe(true);
    expect(prompt).toContain('<business>Harbor &lt;Lane&gt; Answering</business>');
    expect(prompt).toContain('Where they are: Austin, TX');
    expect(prompt).toContain('Works online: (not said yet)');
    expect(prompt).toContain('- hashtags: hashtags to look at on Instagram');
    expect(prompt).toContain('- businessKinds: kinds of business to search for on Alignable');
    expect(prompt).toContain('- worksOnline:');
    expect(prompt).not.toContain('- keywords:');
    expect(prompt).not.toContain('- postSearches:');
    expect(prompt).not.toContain('<main_offer>');
  });
});

describe('what the AI wrote', () => {
  it('keeps hashtags as people tag them, never the business’s name or one everyone uses', () => {
    expect(
      cleanFindWords(
        'instagram',
        ['#Austin Roofing', 'roofleak', 'instagood', 'Harbor Lane', 'AustinRoofing', '!!'],
        'Harbor Lane',
      ),
    ).toEqual(['austinroofing', 'roofleak']);
  });

  it('keeps short phrases for LinkedIn and kinds of business for Alignable, each once', () => {
    expect(
      cleanFindWords('linkedin', [
        '“missed calls”',
        'Missed  calls',
        '#hiring a dispatcher',
        'looking for a really good roofer near me',
      ]),
    ).toEqual(['missed calls', 'hiring a dispatcher']);
    expect(
      cleanFindWords('alignable', ['Roofing Contractor', 'roofing contractor', 'x'.repeat(81)]),
    ).toEqual(['Roofing Contractor']);
  });

  it('keeps only the lists asked for, and works online only when asked', () => {
    const answer = {
      facebookSearches: ['“anyone use a CRM”', 'a phrase far too long for any search to find'],
      hashtags: ['austinroofing'],
      postSearches: ['missed calls'],
      businessKinds: ['instagood'],
      threadsSearches: ['#missed calls', 'anyone use a CRM'],
      xSearches: ['recommend a CRM', 'a phrase far too long for any search to find'],
      keywords: ['CRM', '#HubSpot', 'Acme', 'a keyword far too long'],
      worksOnline: true,
    };
    expect(
      checkedFindWords(
        answer,
        { networks: ['instagram', 'linkedin'], keywords: false, askOnline: false },
        'Acme',
      ),
    ).toEqual({ hashtags: ['austinroofing'], postSearches: ['missed calls'] });
    // Threads' and X's phrases (decision 163): cleaned as Facebook's are, no hashtags, within the words a search finds.
    expect(
      checkedFindWords(
        answer,
        { networks: ['threads', 'x'], keywords: false, askOnline: false },
        'Acme',
      ),
    ).toEqual({
      threadsSearches: ['missed calls', 'anyone use a CRM'],
      xSearches: ['recommend a CRM'],
    });
    // Facebook's phrases (decision 141): cleaned as LinkedIn's are, within the words a search finds anything with.
    expect(
      checkedFindWords(
        answer,
        { networks: ['facebook'], keywords: false, askOnline: false },
        'Acme',
      ),
    ).toEqual({
      facebookSearches: ['anyone use a CRM'],
    });
    expect(
      checkedFindWords(
        { ...answer, hashtags: ['instagood', 'acme'] },
        { networks: ['instagram'], keywords: false, askOnline: true },
        'Acme',
      ),
    ).toEqual({ worksOnline: true });
    expect(
      checkedFindWords(
        { ...answer, worksOnline: null },
        { networks: [], keywords: false, askOnline: true },
        'Acme',
      ),
    ).toEqual({});
    // The keywords (decision 198): only when asked, short, no #, never the business's own name.
    expect(
      checkedFindWords(
        { ...answer, worksOnline: null },
        { networks: [], keywords: true, askOnline: false },
        'Acme',
      ),
    ).toEqual({ keywords: ['CRM', 'HubSpot'] });
  });

  it('keeps keywords short and each once, never the business’s name (decision 198)', () => {
    expect(
      cleanKeywords(
        [
          'CRM',
          'crm',
          '“HubSpot”',
          '#GoHighLevel',
          'AI voice agent',
          'a far too long keyword',
          'Acme',
        ],
        'Acme',
      ),
    ).toEqual(['CRM', 'HubSpot', 'GoHighLevel', 'AI voice agent']);
  });
});
