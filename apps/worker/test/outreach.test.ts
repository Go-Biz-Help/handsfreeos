/**
 * Social Outreach in the worker (docs/outreach.md): data version 2 brings a playbook saved before its questions had
 * answers, and before it had a pace, into today's shape when a reinstall brings it back; version 3 gives one saved
 * before it had a niche, problem, proof and something useful to send those, empty; version 8 gives one each network's
 * own words, empty, nothing said of working online, and nothing written by the AI; version 9 gives one phrases for
 * Facebook's post search, empty, lets go of the hashtags and LinkedIn phrases the AI wrote around who it's for, and
 * asks for them again around its topic (decision 141). Run as the worker runs it.
 */
import { PlaybookDetails } from '@hfos/core/addons/outreach/playbooks';
import { asWorker, rows, sql } from '@hfos/db/client';
import { bootstrapOrganization, closeTestDbs, createTestUser, testDbs } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { outreachAddonWorker } from '../src/addons/outreach';
import { WRITE_WORDS_JOB } from '../src/addons/outreach/words';
import type { AddonDataMigration } from '../src/addons/types';

const admin = () => testDbs().admin.db;
let ws: string;

beforeAll(async () => {
  const owner = await createTestUser('outreach-worker');
  ({ wsId: ws } = await bootstrapOrganization(owner, 'Outreach Worker Co', 'Outreach Worker Co'));
  await rows(
    admin(),
    sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version, data_version)
        values (${ws}, 'outreach', 'installing', '0.1.0', 1)`,
  );
}, 60_000);

afterAll(closeTestDbs);

describe('Social Outreach’s data versions 2 to 9', () => {
  it('gives an older playbook’s questions answers, a pace, follow-ups and empty newer parts, and leaves today’s alone', async () => {
    const before = {
      goal: 'demo',
      offer: null,
      link: null,
      audience: null,
      signs: [],
      skip: [],
      area: null,
      platforms: ['facebook'],
      groupWords: [],
      steps: ['connect', 'message'],
      tone: null,
      samples: [],
      questions: ['Do you use a CRM?', 'Which one?'],
      avoid: [],
      disclaimer: null,
      tags: [],
    };
    const today = PlaybookDetails.parse({
      ...before,
      questions: [{ id: 'q1', text: 'Is it doing what you need?', answers: [] }],
      pace: { messageAfterDays: 2, followUps: 5, followUpGaps: [1, 1, 2, 3, 5] },
      niche: 'Roofers with 2 to 3 crews',
      problem: null,
      proof: [],
      usefulWhat: null,
      usefulLink: null,
      videoLink: null,
      videoScript: null,
      partnerKinds: ['group_admin', 'creator', 'business'],
      onItsNetworks: true,
      facebookSearches: ['anyone use a CRM'],
      hashtags: ['austinroofing'],
      postSearches: [],
      businessKinds: [],
      threadsSearches: [],
      xSearches: [],
      // Keywords for what it offers (decision 198), empty for the AI to write.
      keywords: [],
      worksOnline: false,
      wordsWritten: ['facebook', 'instagram'],
      // What it says (decision 164): nothing of its own, so the starting words.
      script: {},
      // How the first message goes (decision 168): the pitch, as before.
      opens: 'pitch',
      // What the networking chat after an introduction may offer (decision 173): everything, to start.
      networking: { demo: true, call: true, sendPeople: true },
      // How that chat goes (decision 180): as it starts.
      chat: { wrapAfter: 2, questions: 'rarely', story: 'fits', demoWhen: 'asked' },
      // Refer them on posts (decision 174): on, to start.
      refer: true,
    });
    // A partner playbook saved before version 7 kept to its own networks already (decision 81).
    const partners = { ...before, goal: 'partner' };
    // Version 8's, with the AI's hashtags (about who it's for), LinkedIn's phrases the person emptied, and Alignable's.
    const { facebookSearches, ...eight } = {
      ...today,
      hashtags: ['roofingcontractor', 'rooferlife'],
      postSearches: [],
      businessKinds: ['Roofing Contractor'],
      wordsWritten: ['instagram', 'linkedin', 'alignable'],
    };
    void facebookSearches;
    const [old, current, partner, written] = await rows<{ id: string }>(
      admin(),
      sql`insert into addon_outreach.playbooks (workspace_id, name, details)
          values (${ws}, 'Old', ${JSON.stringify(before)}::jsonb),
                 (${ws}, 'Current', ${JSON.stringify(today)}::jsonb),
                 (${ws}, 'Partners', ${JSON.stringify(partners)}::jsonb),
                 (${ws}, 'Written', ${JSON.stringify(eight)}::jsonb)
          returning id`,
    );

    const [org] = await rows<{ organization_id: string }>(
      admin(),
      sql`select organization_id from app.workspaces where id = ${ws}`,
    );
    for (const v of [2, 3, 4, 5, 6, 7, 8, 9]) {
      const step = outreachAddonWorker.dataMigrations![v]!;
      await asWorker(testDbs().worker.db, { workspaceId: ws }, (tx) =>
        step({
          tx,
          manifest: outreachAddonWorker.manifest,
          scope: { workspaceId: ws, organizationId: org!.organization_id },
        } as unknown as Parameters<AddonDataMigration>[0]),
      );
    }

    const after = await rows<{ id: string; details: unknown; updated: boolean }>(
      admin(),
      sql`select id, details, updated_at > created_at as updated from addon_outreach.playbooks
          where workspace_id = ${ws}`,
    );
    const got = (id: string) => after.find((p) => p.id === id)!;
    expect(PlaybookDetails.parse(got(old!.id).details)).toMatchObject({
      questions: [
        { id: 'q1', text: 'Do you use a CRM?', answers: [] },
        { id: 'q2', text: 'Which one?', answers: [] },
      ],
      pace: { messageAfterDays: 1, followUps: 6, followUpGaps: [1, 1, 1, 2, 2, 2] },
      niche: null,
      proof: [],
      usefulLink: null,
      videoLink: null,
      videoScript: null,
      partnerKinds: ['group_admin', 'creator', 'business'],
      // It ran on every network that worked before version 7, and runs on those now.
      platforms: ['facebook', 'linkedin'],
      onItsNetworks: true,
      // Each network's own words, for the AI to write once (decisions 92 and 141).
      facebookSearches: [],
      hashtags: [],
      postSearches: [],
      businessKinds: [],
      // Threads' and X's (decision 163), empty for the AI to write.
      threadsSearches: [],
      xSearches: [],
      // And the keywords (decision 198), empty for the AI to write.
      keywords: [],
      worksOnline: null,
      wordsWritten: [],
    });
    expect(PlaybookDetails.parse(got(partner!.id).details)).toMatchObject({
      platforms: ['facebook'],
      onItsNetworks: true,
      hashtags: [],
      wordsWritten: [],
    });
    expect(got(current!.id)).toMatchObject({ details: today, updated: false });
    // The AI's hashtags go, to be written again around its topic; a list the person emptied stays empty, and stays
    // written, so it isn't filled again; Alignable's kinds of business stay (decision 141).
    expect(PlaybookDetails.parse(got(written!.id).details)).toMatchObject({
      facebookSearches: [],
      hashtags: [],
      postSearches: [],
      businessKinds: ['Roofing Contractor'],
      wordsWritten: ['linkedin', 'alignable'],
    });
    // And the business's words are asked for at once.
    const [asked] = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.scheduled_jobs
          where workspace_id = ${ws} and kind = ${WRITE_WORDS_JOB} and status = 'pending'`,
    );
    expect(asked!.n).toBe(1);
  });
});
