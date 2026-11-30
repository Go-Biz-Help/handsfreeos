/**
 * The IRS letter a business adds for its texting registration (telephony/irs-letter.ts), with the scripted stand-in
 * model: the AI's reading comes back tidied and is kept with the letter, counted as `irs_letter` usage; a file that
 * isn't a PDF or a picture is refused before any AI; and the letter opens only from a short link, for its own business.
 */
import { randomInt } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, signInTestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scriptedAi } from '../src/ai/scripted';
import { pdfPages } from '../src/telephony/irs-letter';
import { admin, makeWorld, type World } from './booking-world';

let w: World;
let other: World;
let bearer: string;

/** A one-page PDF, as small as one gets. */
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n',
  'latin1',
);

const post = (url: string, body: unknown, auth: string | null = bearer) =>
  w.app.inject({
    method: 'POST',
    url,
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': `198.51.100.${randomInt(1, 250)}`,
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    payload: JSON.stringify(body),
  });

beforeAll(async () => {
  w = await makeWorld('irsletter', {
    ai: {
      provider: scriptedAi([
        {
          when: /^Read this document\.$/,
          json: () => ({
            kind: 'cp575',
            legalName: ' IRSLETTER  BOOKING HVAC LLC ',
            ein: '12 3456789',
            issuedOn: '2026-10-02',
          }),
        },
      ]),
    },
  });
  other = await makeWorld('irsother');
  bearer = await signInTestUser(w.owner);
}, 120_000);

afterAll(async () => {
  await w?.app.close();
  await other?.app.close();
  await closeTestDbs();
});

describe('the IRS letter', () => {
  it('counts a PDF’s pages', () => {
    expect(pdfPages(PDF)).toBe(1);
  });

  it('is read by the AI, kept with what it read, and opens from a short link', async () => {
    const res = await post('/v1/telephony/irs-letter', {
      workspaceId: w.workspaceId,
      name: 'CP575.pdf',
      mimeType: 'application/pdf',
      data: PDF.toString('base64'),
    });
    expect(res.statusCode, res.body).toBe(200);
    const out = res.json() as {
      letterId: string;
      name: string;
      reading: { kind: string; legalName: string; ein: string; issuedOn: string };
    };
    expect(out).toMatchObject({
      name: 'CP575.pdf',
      reading: {
        kind: 'cp575',
        legalName: 'IRSLETTER BOOKING HVAC LLC',
        ein: '12-3456789',
        issuedOn: '2026-10-02',
      },
    });
    const [kept] = await rows<{ object_path: string; uploaded_by: string }>(
      admin(),
      sql`select object_path, uploaded_by from app.registration_letters where id = ${out.letterId}`,
    );
    expect(kept!.object_path.startsWith(`${w.workspaceId}/registration-letters/`)).toBe(true);
    expect(kept!.uploaded_by).toBe(w.owner.id);
    const used = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.ai_usage where workspace_id = ${w.workspaceId} and source = 'irs_letter'`,
    );
    expect(used[0]!.n).toBe(1);

    const link = await post('/v1/telephony/irs-letter/link', {
      workspaceId: w.workspaceId,
      letterId: out.letterId,
    });
    expect(link.statusCode, link.body).toBe(200);
    expect((link.json() as { url: string }).url).toContain('registration-letters');

    // Another business's letter isn't this one's to open.
    const elsewhere = await post('/v1/telephony/irs-letter/link', {
      workspaceId: other.workspaceId,
      letterId: out.letterId,
    });
    expect(elsewhere.statusCode).toBe(403);
  });

  it('refuses a file that isn’t a PDF it can open, before any AI', async () => {
    const fake = await post('/v1/telephony/irs-letter', {
      workspaceId: w.workspaceId,
      name: 'letter.pdf',
      mimeType: 'application/pdf',
      data: Buffer.from('not a pdf at all, just words that go on long enough').toString('base64'),
    });
    expect(fake.statusCode).toBe(400);
    expect(fake.json()).toMatchObject({ error: { rule: 'letter_unreadable' } });
    const picture = await post('/v1/telephony/irs-letter', {
      workspaceId: w.workspaceId,
      name: 'letter.png',
      mimeType: 'image/png',
      data: Buffer.from('this is not a picture either, only some words').toString('base64'),
    });
    expect(picture.statusCode).toBe(400);
    expect(
      await post('/v1/telephony/irs-letter', {
        workspaceId: w.workspaceId,
        name: 'letter.doc',
        mimeType: 'application/msword',
        data: PDF.toString('base64'),
      }).then((r) => r.statusCode),
    ).toBe(400);
  });
});
