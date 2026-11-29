/**
 * Each person's own email signature (messaging/signature.ts, 20261027038000): the HTML one cleaned before it's kept,
 * theirs alone to read and change, on the emails they write (unless they leave it off one), never on a campaign's,
 * saved by the guided email setup's optional last question, and gone when they leave the business.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import { as, closeTestDbs, createTestUser, testDbs, uniq, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { HfosError } from '../src/errors';
import { executeCommand, executeQuery } from '../src/kernel/execute';
import type { CommandDef, HumanActor, QueryDef, RequestMeta } from '../src/kernel/types';
import {
  emailGuidedDraftOf,
  emailGuidedProblems,
  emailGuidedScreensFor,
  emailGuidedSignatureLine,
  emailGuidedSignatureToSave,
  emailHtml,
  emailSignatureHtml,
  EMAIL_SIGNATURE_WORDS,
  EmailGuidedAnswers,
  NO_EMAIL_SETUP,
  cleanSignatureText,
  startingEmailGuidedAnswers,
  withSignatureText,
} from '../src';
import {
  cleanSignatureHtml,
  emailComposeOptions,
  emailSetupApply,
  emailSetupGet,
  emailSignatureGet,
  emailSignatureSave,
  messageSend,
  organizationCreate,
  personCreate,
  sendableSignature,
} from '../src/server';

const db = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = (): RequestMeta => ({ correlationId: randomUUID(), channel: 'test' });
const run = <I extends z.ZodType, O extends z.ZodType>(
  cmd: CommandDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeCommand(db(), cmd, input, human(u), meta()).then((r) => r.output);
const ask = <I extends z.ZodType, O extends z.ZodType>(
  q: QueryDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeQuery(db(), q, input, human(u), meta());

describe('cleaning an HTML signature', () => {
  it('keeps a signature maker’s tables, inline styles, links and https pictures as pasted', () => {
    const pasted =
      '<table cellpadding="0" style="font-family:Arial"><tr><td style="color:#1f2937;padding:0 8px">' +
      '<img src="https://cdn.example.com/logo.png" width="80" alt="Bayou"></td>' +
      '<td><b>Dana Reyes</b><br><a href="https://bayouplumbing.com">bayouplumbing.com</a> · ' +
      '<a href="tel:+15045550142">(504) 555-0142</a> · <a href="mailto:dana@bayou.example">Email</a></td></tr></table>';
    const { html, removed } = cleanSignatureHtml(pasted);
    expect(removed).toEqual({});
    expect(html).toContain('<table');
    expect(html).toContain('style="color:#1f2937;padding:0 8px"');
    expect(html).toContain('src="https://cdn.example.com/logo.png"');
    expect(html).toContain('href="tel:+15045550142"');
    expect(html).toContain('href="mailto:dana@bayou.example"');
    // Links open on their own, and never tell the page they came from.
    expect(html).toMatch(
      /<a href="https:\/\/bayouplumbing\.com" target="_blank" rel="noopener noreferrer">/,
    );
  });

  it('takes out what email can’t carry safely, and counts each kind once', () => {
    const { html, removed } = cleanSignatureHtml(
      '<p onclick="steal()">Dana</p><script>alert(1)</script><style>p{color:red}</style>' +
        '<a href="javascript:alert(1)">bad</a><img src="http://insecure.example/a.png">' +
        '<img src="data:image/png;base64,AAAA"><iframe src="https://evil.example"></iframe>' +
        '<form action="https://evil.example"><input name="pw"></form>' +
        '<svg><circle r="4"></circle></svg>',
    );
    expect(html).not.toMatch(
      /script|onclick|javascript:|<style|iframe|<form|<input|<svg|data:image|http:\/\//,
    );
    expect(html).toContain('Dana');
    expect(removed).toMatchObject({
      script: 1,
      style: 1,
      action: 1,
      link: 1,
      picture: 2,
      frame: 1,
      form: 1,
    });
    expect(EMAIL_SIGNATURE_WORDS.tookOut(removed)).toMatch(
      /^We took out \d+ things email can’t carry safely: a script, /,
    );
  });

  it('drops styles that reach outside the signature or load something', () => {
    const { html } = cleanSignatureHtml(
      '<div style="position:fixed;top:0;background:url(https://track.example/p.gif);color:#333">Dana</div>',
    );
    expect(html).not.toMatch(/position|url\(/);
    expect(html).toContain('color:#333');
  });

  it('cleans the kept HTML once more before it goes, and makes plain text from HTML alone', () => {
    const s = sendableSignature({
      text: '',
      html: '<b>Dana Reyes</b><script>x()</script><br>Owner',
    });
    expect(s?.html).toBe('<b>Dana Reyes</b><br />Owner');
    expect(s?.text).toBe('Dana Reyes\nOwner');
    expect(sendableSignature(null)).toBeNull();
    expect(sendableSignature({ text: '  ', html: '' })).toBeNull();
  });
});

describe('the email’s two parts', () => {
  it('puts the plain text one under the usual “-- ” line', () => {
    expect(withSignatureText('Hi Mike,\nSee you Thursday.\n\n', { text: 'Dana', html: null })).toBe(
      'Hi Mike,\nSee you Thursday.\n\n-- \nDana',
    );
    expect(withSignatureText('Hi', null)).toBe('Hi');
  });

  it('tidies the plain text one, and stays quick on long runs of spaces', () => {
    expect(cleanSignatureText('\r\n  \nDana  \r\n\n\n\nBayou Plumbing\t\n\n')).toBe(
      'Dana\n\nBayou Plumbing',
    );
    const spaces = ' '.repeat(200_000);
    const started = Date.now();
    expect(withSignatureText(`Hi${spaces}x${spaces}`, { text: 'Dana', html: null })).toBe(
      `Hi${spaces}x\n\n-- \nDana`,
    );
    expect(cleanSignatureText(`Dana${spaces}x${spaces}`)).toBe(`Dana${spaces}x`);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('draws the HTML one under the words, or the plain text one with its links clickable', () => {
    const html = emailHtml(
      'Hi Mike',
      null,
      null,
      emailSignatureHtml({ text: 'Dana', html: '<b>Dana R.</b>' }),
    );
    expect(html.indexOf('Hi Mike')).toBeLessThan(html.indexOf('<b>Dana R.</b>'));
    const plain = emailSignatureHtml({
      text: 'Dana <Owner>\nhttps://bayouplumbing.com',
      html: null,
    });
    expect(plain).toContain('Dana &lt;Owner&gt;<br>');
    expect(plain).toMatch(/<a href="https:\/\/bayouplumbing\.com"/);
    expect(emailSignatureHtml(null)).toBe('');
  });
});

describe('the guided email setup’s optional last question', () => {
  const answers = (over: Record<string, unknown> = {}) =>
    EmailGuidedAnswers.parse({ with: 'domain', domain: 'bayou.example', name: 'Bayou', ...over });

  it('is asked on either path, just before Check it over', () => {
    expect(emailGuidedScreensFor({ with: 'free' })).toEqual(['which', 'signature', 'review']);
    expect(emailGuidedScreensFor({ with: 'domain' }).slice(-2)).toEqual(['signature', 'review']);
  });

  it('starts from the signature they already have', () => {
    expect(
      startingEmailGuidedAnswers({ ...NO_EMAIL_SETUP, mySignature: { text: 'Dana', html: '' } })
        .signature,
    ).toEqual({ text: 'Dana', html: '', skipped: false });
    expect(
      startingEmailGuidedAnswers({ ...NO_EMAIL_SETUP, mySignature: { text: '', html: '' } })
        .signature,
    ).toBeNull();
  });

  it('saves only a filled one that wasn’t skipped, and says which', () => {
    expect(emailGuidedSignatureToSave(answers())).toBeNull();
    expect(emailGuidedSignatureLine(answers())).toBeNull();
    const typed = answers({ signature: { text: 'Dana' } });
    expect(emailGuidedSignatureToSave(typed)).toEqual({ text: 'Dana', html: '' });
    expect(emailGuidedSignatureLine(typed)).toBe('Plain text');
    const skipped = answers({ signature: { text: 'Dana', skipped: true } });
    expect(emailGuidedSignatureToSave(skipped)).toBeNull();
    expect(emailGuidedSignatureLine(skipped)).toBe('Skipped');
    expect(emailGuidedSignatureLine(answers({ signature: {} }))).toBe('None');
  });

  it('says when one is too long, unless it was skipped', () => {
    const long = answers({ signature: { text: 'line\n'.repeat(40) } });
    expect(emailGuidedProblems('signature', long, NO_EMAIL_SETUP)).toEqual([
      { path: 'email.signature.text', message: expect.stringContaining('30 lines') },
    ]);
    expect(
      emailGuidedProblems(
        'signature',
        { ...long, signature: { ...long.signature!, skipped: true } },
        NO_EMAIL_SETUP,
      ),
    ).toEqual([]);
  });

  it('keeps a long HTML one out of the saved draft, so the rest still save', () => {
    const big = answers({ signature: { text: 'Dana', html: `<p>${'x'.repeat(29_000)}</p>` } });
    expect(emailGuidedDraftOf(big).signature).toEqual({ text: 'Dana', html: '', skipped: false });
    const small = answers({ signature: { text: 'Dana', html: '<b>Dana</b>' } });
    expect(emailGuidedDraftOf(small)).toBe(small);
  });
});

describe('against the database', () => {
  const u = uniq();
  let dana: TestUser;
  let sam: TestUser;
  let wsId: string;
  let mikeId: string;

  const saved = (as: TestUser) => ask(emailSignatureGet, { workspaceId: wsId }, as);
  const kept = (messageId: string) =>
    rows<{ signature: { text: string; html: string | null } | null }>(
      admin(),
      sql`select signature from app.messages where id = ${messageId}`,
    ).then((r) => r[0]!.signature);
  const send = (as: TestUser, over: Record<string, unknown> = {}) =>
    run(
      messageSend,
      {
        workspaceId: wsId,
        personId: mikeId,
        channel: 'email',
        subject: 'Your water heater',
        body: 'Hi Mike, the 50-gallon is $1,480 installed.',
        ...over,
      },
      as,
    );

  beforeAll(async () => {
    [dana, sam] = await Promise.all([
      createTestUser('signature-dana'),
      createTestUser('signature-sam'),
    ]);
    const org = await run(organizationCreate, { businessName: `Bayou Plumbing ${u}` }, dana);
    wsId = org.workspaceId;
    await rows(
      admin(),
      sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${wsId}, ${sam.id}, 'member')`,
    );
    mikeId = (
      await run(
        personCreate,
        { workspaceId: wsId, firstName: 'Mike', lastName: 'Lee', email: `mike-${u}@example.com` },
        dana,
      )
    ).personId;
  });
  afterAll(closeTestDbs);

  it('keeps the plain text tidied and the HTML cleaned, and says what cleaning took out', async () => {
    expect(await saved(dana)).toEqual({ text: '', html: '', auto: true, saved: false });
    const out = await run(
      emailSignatureSave,
      {
        workspaceId: wsId,
        text: 'Dana Reyes  \r\nOwner, Bayou Plumbing\n\n\n\n(504) 555-0142\n',
        html: '<b>Dana Reyes</b><script>x()</script>',
      },
      dana,
    );
    expect(out).toMatchObject({
      text: 'Dana Reyes\nOwner, Bayou Plumbing\n\n(504) 555-0142',
      html: '<b>Dana Reyes</b>',
      auto: true,
      kept: true,
      changed: true,
      removed: { script: 1 },
    });
    expect(await saved(dana)).toMatchObject({ html: '<b>Dana Reyes</b>', saved: true });
    // The history says it changed and which boxes are filled, never the words.
    const [event] = await rows<{ after: Record<string, unknown> }>(
      admin(),
      sql`select after from app.audit_logs where workspace_id = ${wsId} and action = 'email_signature.save'`,
    );
    expect(event?.after).toEqual({ kept: true, text: true, html: true, auto: true });
  });

  it('is theirs alone: nobody else on the team sees or changes it', async () => {
    expect(await saved(sam)).toMatchObject({ saved: false });
    await run(emailSignatureSave, { workspaceId: wsId, text: 'Sam' }, sam);
    expect(await saved(dana)).toMatchObject({ text: expect.stringContaining('Dana'), saved: true });
    expect(await saved(sam)).toMatchObject({ text: 'Sam', saved: true });
    // Row security shows each of them only their own row.
    const seen = await as(sam)((tx) =>
      rows<{ text: string }>(
        tx,
        sql`select text from app.email_signatures where workspace_id = ${wsId}`,
      ),
    );
    expect(seen).toEqual([{ text: 'Sam' }]);
    const changed = await as(sam)((tx) =>
      rows<{ user_id: string }>(
        tx,
        sql`update app.email_signatures set text = 'Hijacked' where workspace_id = ${wsId} and user_id = ${dana.id}
            returning user_id`,
      ),
    );
    expect(changed).toEqual([]);
  });

  it('refuses one too long to keep, saying how to fix it', async () => {
    try {
      await run(emailSignatureSave, { workspaceId: wsId, text: 'x\n'.repeat(31) }, dana);
      throw new Error('expected a refusal');
    } catch (e) {
      expect(e).toBeInstanceOf(HfosError);
      expect((e as HfosError).code).toBe('validation');
      expect(JSON.stringify((e as HfosError).details)).toMatch(/30 lines or fewer/);
    }
  });

  it('goes on the emails they write, kept with each one, and the composer knows it', async () => {
    const options = await ask(emailComposeOptions, { workspaceId: wsId, personId: mikeId }, dana);
    expect(options.signature).toMatchObject({ auto: true, html: '<b>Dana Reyes</b>' });
    const sent = await send(dana);
    expect(await kept(sent.messageId)).toEqual({
      text: 'Dana Reyes\nOwner, Bayou Plumbing\n\n(504) 555-0142',
      html: '<b>Dana Reyes</b>',
    });
  });

  it('stays off one email when they say so, and goes on one when it isn’t on every email', async () => {
    expect(await kept((await send(dana, { signature: false })).messageId)).toBeNull();
    await run(emailSignatureSave, { workspaceId: wsId, text: 'Sam', auto: false }, sam);
    expect(await kept((await send(sam)).messageId)).toBeNull();
    expect(await kept((await send(sam, { signature: true })).messageId)).toEqual({
      text: 'Sam',
      html: null,
    });
  });

  it('comes off with both boxes empty', async () => {
    const out = await run(emailSignatureSave, { workspaceId: wsId, text: '', html: '' }, sam);
    expect(out).toMatchObject({ kept: false, changed: true });
    expect(await saved(sam)).toMatchObject({ saved: false });
    expect(await kept((await send(sam, { signature: true })).messageId)).toBeNull();
  });

  it('is saved by the guided setup’s Set it up when filled, and left alone when skipped', async () => {
    const start = await ask(emailSetupGet, { workspaceId: wsId }, dana);
    expect(start.state.mySignature).toMatchObject({ html: '<b>Dana Reyes</b>' });
    expect(start.guided?.signature).toMatchObject({ html: '<b>Dana Reyes</b>', skipped: false });
    const email = {
      with: 'free',
      freeLocal: `bayou${u}`.replace(/[^a-z0-9]/g, ''),
      name: 'Bayou Plumbing',
    };
    const skipped = await run(
      emailSetupApply,
      { workspaceId: wsId, email: { ...email, signature: { text: 'New', skipped: true } } },
      dana,
    );
    expect(skipped.changes).not.toContain('Saves your email signature');
    expect(await saved(dana)).toMatchObject({ html: '<b>Dana Reyes</b>' });
    const filled = await run(
      emailSetupApply,
      { workspaceId: wsId, email: { ...email, signature: { text: 'Dana R.', html: '' } } },
      dana,
    );
    expect(filled.changes).toContain('Saves your email signature');
    expect(await saved(dana)).toMatchObject({ text: 'Dana R.', html: '', saved: true });
  });

  it('goes when they leave the business', async () => {
    await run(emailSignatureSave, { workspaceId: wsId, text: 'Sam again' }, sam);
    await rows(
      admin(),
      sql`delete from app.workspace_memberships where workspace_id = ${wsId} and user_id = ${sam.id}`,
    );
    const left = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.email_signatures where workspace_id = ${wsId} and user_id = ${sam.id}`,
    );
    expect(left[0]!.n).toBe(0);
  });
});
