/**
 * Keywords for what the business offers and who it competes with (docs/outreach.md, decision 198, the owner's "search
 * keywords like crm, hubspot, highlevel, invoice, email, ai chat, ai voice, sms provider, basically all the things we
 * provide and our competitors"): searched first on every network with a post search, every hour on Threads and X,
 * and a post one finds kept for the AI's check only when it asks or weighs something. Pure: no database.
 */
import { describe, expect, it } from 'vitest';
import {
  blankPlaybook,
  hasKeywordsOn,
  ownKeywords,
  PlaybookDetails as PlaybookDetailsSchema,
  upgradePlaybookDetails,
  type PlaybookDetails,
} from '../../src/addons/outreach/playbooks';
import {
  asksOrWeighs,
  foundByKeyword,
  hourNumber,
  looksEnglish,
  KEYWORD_SEARCHES,
  postLook,
  postSearchWords,
  PostWordsInput,
  WATCH_EVERY_MINUTES,
  WATCH_KEYWORDS,
  watchSearchWords,
  type PostLookPlaybook,
} from '../../src/addons/outreach/posts';
import { KEYWORDS_ASKED } from '../../src/addons/outreach/topics';
import { keywordsHint, OUTREACH_WORDS as W } from '../../src/addons/outreach/words';

const playbook = (over: Partial<PlaybookDetails> = {}): PlaybookDetails => ({
  ...blankPlaybook(),
  niche: 'Owners of service businesses',
  ...over,
});

const KEYWORDS = [
  'CRM',
  'HubSpot',
  'GoHighLevel',
  'invoicing software',
  'AI voice',
  'SMS provider',
];

describe('the keywords list (decision 198)', () => {
  it('is on a customers’ playbook that runs on a network with a post search', () => {
    expect(hasKeywordsOn(playbook())).toBe(true);
    expect(hasKeywordsOn(playbook({ platforms: ['threads'] }))).toBe(true);
    expect(hasKeywordsOn(playbook({ platforms: ['instagram', 'alignable'] }))).toBe(false);
    expect(hasKeywordsOn(playbook({ goal: 'partner' }))).toBe(false);
  });

  it('is its own words, none once the AI wrote it and the person emptied it, or null before the AI wrote it', () => {
    expect(ownKeywords({ keywords: ['CRM'] })).toEqual(['CRM']);
    expect(ownKeywords({ keywords: [], keywordsWritten: true })).toEqual([]);
    expect(ownKeywords({})).toBeNull();
  });

  it('reads on a playbook saved before it, as an empty list', () => {
    const before = { ...blankPlaybook(), niche: 'Roofers' } as Record<string, unknown>;
    delete before['keywords'];
    const read = PlaybookDetailsSchema.parse(upgradePlaybookDetails(before));
    expect(read.keywords).toEqual([]);
    expect(read.keywordsWritten).toBeUndefined();
  });

  it('says under the list who wrote it', () => {
    expect(keywordsHint({})).toBe(W.keywords.notYet);
    expect(keywordsHint({ keywords: ['CRM'] })).toBe(W.keywords.own);
    expect(keywordsHint({ keywords: ['CRM'], keywordsWritten: true })).toBe(W.keywords.written);
    expect(keywordsHint({ keywords: [], keywordsWritten: true })).toBe(W.keywords.none);
  });
});

describe('searching with the keywords (decision 198)', () => {
  const kept = (over: Partial<PlaybookDetails>) => ({ details: playbook(over) });
  const own = kept({
    threadsSearches: ['lead follow up', 'missed calls', 'losing leads'],
    facebookSearches: ['anyone use a CRM', 'lead follow up'],
    postSearches: ['speed to lead', 'missed calls', 'losing leads', 'follow up system'],
    keywords: KEYWORDS,
  });

  it('takes every keyword each hour on Threads and X, before the hour’s own phrases', () => {
    expect(KEYWORDS_ASKED.most).toBeLessThanOrEqual(KEYWORD_SEARCHES.threads.perTurn);
    expect(postSearchWords([own], 'threads', 0)).toEqual([
      ...KEYWORDS,
      'lead follow up',
      'missed calls',
    ]);
    // The next hour: every keyword again, and the next of its own phrases.
    expect(postSearchWords([own], 'threads', 1)).toEqual([
      ...KEYWORDS,
      'losing leads',
      'lead follow up',
    ]);
  });

  it('takes 8 a day on Facebook on top of its own phrases, and 2 within LinkedIn’s 5', () => {
    const fb = postSearchWords([own], 'facebook', 0);
    expect(fb.slice(0, KEYWORDS.length)).toEqual(KEYWORDS);
    expect(fb).toContain('anyone use a CRM');
    const li = postSearchWords([own], 'linkedin', 0);
    expect(li).toHaveLength(5);
    expect(li.slice(0, 2)).toEqual(['CRM', 'HubSpot']);
    // The next day, the next 2 keywords.
    expect(postSearchWords([own], 'linkedin', 1).slice(0, 2)).toEqual([
      'GoHighLevel',
      'invoicing software',
    ]);
  });

  it('goes round a long list in turn, each keyword once whatever the capitals', () => {
    const many = Array.from({ length: 20 }, (_, i) => `tool ${i + 1}`);
    const words = postSearchWords([kept({ keywords: [...many, 'TOOL 1'] })], 'threads', 0);
    expect(words).toHaveLength(KEYWORD_SEARCHES.threads.perTurn);
    expect(postSearchWords([kept({ keywords: many })], 'threads', 1)[0]).toBe('tool 13');
  });

  it('searches nothing extra where there are no keywords, or the network has no post search', () => {
    expect(postSearchWords([kept({ threadsSearches: ['missed calls'] })], 'threads', 0)).toEqual([
      'missed calls',
    ]);
    expect(postSearchWords([kept({ keywords: KEYWORDS })], 'instagram', 0)).not.toContain('CRM');
  });
});

describe('Facebook’s hourly look with the keywords (decision 198, the owner’s “Yes, hourly on Facebook too”)', () => {
  const kept = (over: Partial<PlaybookDetails>) => ({ details: playbook(over) });
  const many = Array.from({ length: 10 }, (_, i) => `tool ${i + 1}`);

  it('takes only the keywords, a few an hour in turn, never the network’s own phrases', () => {
    const own = kept({ facebookSearches: ['anyone use a CRM'], keywords: many });
    expect(watchSearchWords([own], 'facebook', 0)).toEqual(many.slice(0, WATCH_KEYWORDS));
    // The next hour, the next few, going round.
    expect(watchSearchWords([own], 'facebook', 1)).toEqual([
      ...many.slice(WATCH_KEYWORDS),
      ...many.slice(0, 2 * WATCH_KEYWORDS - many.length),
    ]);
    expect(watchSearchWords([own], 'facebook', 0)).not.toContain('anyone use a CRM');
    // A short list, all of it every hour.
    expect(watchSearchWords([kept({ keywords: KEYWORDS })], 'facebook', 7)).toHaveLength(
      KEYWORDS.length,
    );
  });

  it('takes none on a network with no post search, or from a playbook not on the network', () => {
    expect(watchSearchWords([kept({ keywords: KEYWORDS })], 'instagram', 0)).toEqual([]);
    expect(
      watchSearchWords([kept({ keywords: KEYWORDS, platforms: ['threads'] })], 'facebook', 0),
    ).toEqual([]);
  });

  it('looks about every hour, and is asked for by the look alone', () => {
    expect(WATCH_EVERY_MINUTES).toEqual([50, 70]);
    expect(hourNumber(Date.parse('1970-01-01T02:59:00Z'))).toBe(2);
    expect(PostWordsInput.parse({ workspaceId: crypto.randomUUID() }).watch).toBe(false);
  });
});

describe('a post a keyword found (decision 198)', () => {
  const found: PostLookPlaybook = {
    id: 'pb-1',
    name: 'CRM demos',
    details: {
      signs: [],
      skip: [],
      groupWords: [],
      threadsSearches: ['lead follow up'],
      keywords: KEYWORDS,
    },
  };
  const other: PostLookPlaybook = {
    ...found,
    id: 'pb-2',
    details: { ...found.details, keywords: [] },
  };

  it('asks or weighs something: a question, an alternative, a switch, the best one for something', () => {
    expect(asksOrWeighs('Which CRM do you all use for a small cleaning company?')).toBe(true);
    expect(asksOrWeighs('Looking for a good SMS provider')).toBe(true);
    expect(asksOrWeighs('Thinking about switching from HubSpot to something cheaper')).toBe(true);
    expect(asksOrWeighs('Best CRM out there for roofers, go')).toBe(true);
    expect(asksOrWeighs('Need an alternative to GoHighLevel')).toBe(true);
    expect(asksOrWeighs('We just moved our whole team onto HubSpot. Love it.')).toBe(false);
    expect(asksOrWeighs('Our CRM webinar is live tomorrow at noon.')).toBe(false);
  });

  it('is worth the AI’s check when it asks or weighs, for the playbook whose keyword found it', () => {
    const look = postLook([other, found], 'Which CRM should I use for my HVAC crew?', {
      platform: 'threads',
      words: 'crm',
    });
    expect(look.worth).toBe(true);
    expect(look.playbookId).toBe('pb-1');
    expect(look.reasons).toContain('Found with the keyword “crm”');
  });

  it('isn’t, when it only names the keyword: the AI isn’t paid to read every post that does', () => {
    expect(
      postLook([found], 'Just closed our biggest month ever thanks to GoHighLevel.', {
        platform: 'threads',
        words: 'GoHighLevel',
      }).worth,
    ).toBe(false);
  });

  it('is only a keyword’s on a network with a post search', () => {
    expect(foundByKeyword([found], 'threads', 'HubSpot')?.playbookId).toBe('pb-1');
    expect(foundByKeyword([found], 'instagram', 'HubSpot')).toBeNull();
    expect(foundByKeyword([found], 'threads', 'Salesforce')).toBeNull();
    expect(foundByKeyword([found], 'threads', null)).toBeNull();
  });
});

describe('a post in English (decision 198, the owner’s “make sure they are speaking english”)', () => {
  it('reads as English when its letters are plain and enough of its words are English’s everyday ones', () => {
    expect(looksEnglish('Which CRM should I use for my HVAC crew?')).toBe(true);
    expect(looksEnglish('Looking for a good SMS provider, any ideas?')).toBe(true);
    expect(
      looksEnglish('Anyone have a CRM they’d recommend for a 3 person cleaning company?'),
    ).toBe(true);
  });

  it('doesn’t in another language, or when too short to tell', () => {
    expect(looksEnglish('¿Alguien me recomienda un CRM para pequeñas empresas?')).toBe(false);
    expect(looksEnglish('Порадьте CRM для малого бізнесу, будь ласка')).toBe(false);
    expect(
      looksEnglish('Quelqu’un peut me conseiller un bon CRM pour une petite entreprise ?'),
    ).toBe(false);
    expect(looksEnglish('Alguém recomenda um CRM bom para pequenas empresas?')).toBe(false);
    expect(looksEnglish('CRM?')).toBe(false);
  });
});
