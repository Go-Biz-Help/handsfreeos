/**
 * Tasks reaching whoever has them (the owner, 29 Nov 2026: "do tasks send reminders and alerts to the users? if not
 * they need to"), on the real database with the stand-in push sender and Mailpit:
 * - **The 8 AM push:** each person with tasks due today or overdue hears how many, with the first few by name; one
 *   done, in the Deleted bin, due later or someone else's isn't counted. Once a day, then the next 8 AM.
 * - **The morning summary** lists a person's own tasks apart, and an overdue one isn't listed twice.
 * - **Given a task:** the new assignee gets an email beside the push, unless they gave it to themselves or turned it
 *   off in Settings → Account.
 * - **Remind me before:** a task with a time pings once, as early as it says (`task_soon`), or at the time when that
 *   early moment had already gone.
 */
import { randomUUID } from 'node:crypto';
import {
  addDays,
  executeCommand,
  localDateOf,
  localInstant,
  PushData,
  pushDeviceRegister,
  taskComplete,
  taskCreate,
  taskUpdate,
  whenFrom,
  type CommandDef,
  type HumanActor,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { taskAssignedEmail } from '../src/emails/templates';
import type { FakePushSent, PushMessage } from '../src/push/index';
import { taskDueKey } from '../src/reminders/task-due';
import {
  nextTasksTodayAt,
  TASKS_TODAY_JOB,
  tasksTodayBody,
  tasksTodayKey,
  tasksTodayTitle,
} from '../src/reminders/tasks-today';
import { attentionWorld, type AttentionWorld } from './attention-world';
import {
  admin,
  api,
  CHI,
  drain,
  jobRow,
  mailTo,
  post,
  run,
  runDue,
  waitForMail,
} from './booking-world';

const actorOf = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const as = <T = unknown>(u: TestUser, cmd: CommandDef, input: unknown): Promise<T> =>
  executeCommand(api(), cmd, input, actorOf(u), {
    correlationId: randomUUID(),
    channel: 'test',
  }).then((r) => r.output as T);

const dataOf = (m: PushMessage) => PushData.parse(m.data);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

let w: AttentionWorld;
let daleToken: string;
let marcoToken: string;

async function phoneOf(u: TestUser, label: string): Promise<string> {
  const token = `ExponentPushToken[${label}-${randomUUID().slice(0, 12)}]`;
  await as(u, pushDeviceRegister, {
    platform: 'ios',
    token,
    appVersion: '1.0.0',
    deviceName: label,
  });
  return token;
}

const sent = (): readonly FakePushSent[] => w.s.push.fake.sent;
const pushesTo = (token: string, category: string, from = 0) =>
  sent()
    .slice(from)
    .map((s) => s.message)
    .filter((m) => m.to === token && dataOf(m).category === category);

beforeAll(async () => {
  w = await attentionWorld('taskrem');
  daleToken = await phoneOf(w.owner, 'dale-iphone');
  marcoToken = await phoneOf(w.member, 'marco-iphone');
});
afterAll(async () => {
  await w?.app.close();
  await closeTestDbs();
});

describe('the words', () => {
  it('counts today’s and the overdue ones, and names the first three', () => {
    expect(tasksTodayTitle(3, 1)).toBe('3 tasks due today · 1 overdue');
    expect(tasksTodayTitle(1, 0)).toBe('1 task due today');
    expect(tasksTodayTitle(0, 2)).toBe('2 overdue tasks');
    expect(tasksTodayTitle(0, 1)).toBe('1 overdue task');
    const t = (title: string) => ({ title });
    expect(tasksTodayBody([t('Call Bob'), t('Order filters')])).toBe('Call Bob · Order filters');
    expect(tasksTodayBody([t('A'), t('B'), t('C'), t('D'), t('E')])).toBe('A · B · C · and 2 more');
  });

  it('emails what the task is, when it’s due and who it’s about', () => {
    const mail = taskAssignedEmail({
      by: 'Dale Owner',
      business: 'Lone Star HVAC',
      title: 'Call Bob back',
      due: 'Fri, Nov 29 at 3:00 PM',
      about: 'Bob Burroughs',
      notes: 'He wants the quote for the new unit.',
      link: 'https://app.example/app/w/1/tasks',
    });
    expect(mail.subject).toBe('Task for you: Call Bob back, due Fri, Nov 29 at 3:00 PM');
    expect(mail.text).toContain('Dale Owner gave you a task at Lone Star HVAC.');
    expect(mail.text).toContain('About: Bob Burroughs');
    expect(mail.text).toContain('Notes: He wants the quote for the new unit.');
    expect(mail.text).toContain('Open your tasks: https://app.example/app/w/1/tasks');
    const bare = taskAssignedEmail({
      by: null,
      business: 'Lone Star HVAC',
      title: 'Order filters',
      due: null,
      about: null,
      notes: null,
      link: 'https://app.example/app/w/1/tasks',
    });
    expect(bare.subject).toBe('Task for you: Order filters');
    expect(bare.text).toContain('Someone gave you a task at Lone Star HVAC.');
    expect(bare.text).not.toContain('Due:');
  });
});

describe('the 8 AM push', () => {
  it('tells each person how many tasks they have today and overdue, once, then waits for the next 8 AM', async () => {
    // Armed for the business's next 8 AM, as the hourly plan does; the test route runs it as of then.
    const at = nextTasksTodayAt(Date.now(), CHI);
    await rows(
      admin(),
      sql`insert into app.scheduled_jobs (organization_id, workspace_id, kind, dedupe_key, run_at, payload)
          values (${w.organizationId}, ${w.workspaceId}, ${TASKS_TODAY_JOB}, ${tasksTodayKey(w.workspaceId)},
            ${new Date(at).toISOString()}::timestamptz, '{}'::jsonb)
          on conflict (kind, dedupe_key) where status = 'pending' and dedupe_key is not null
          do update set run_at = excluded.run_at`,
    );
    const day = localDateOf(at, CHI);
    const allDay = (d: string) => new Date(localInstant(d, '00:00', CHI)).toISOString();
    const timed = (d: string, clock: string) => new Date(localInstant(d, clock, CHI)).toISOString();
    const task = (title: string, dueAt: string, more: Record<string, unknown> = {}) =>
      run(w, taskCreate, { workspaceId: w.workspaceId, title, dueAt, ...more });
    // Dale's: two today (one at 3 PM), one overdue; one done and one tomorrow don't count.
    await task('Send the invoice', allDay(day));
    await task('Call Bob back', timed(day, '15:00'), { allDay: false });
    await task('Order filters', allDay(addDays(day, -2)));
    const done = await task('Done already', allDay(day));
    await run(w, taskComplete, { workspaceId: w.workspaceId, taskId: done.taskId });
    await task('Tomorrow’s', allDay(addDays(day, 1)));
    // Marco's, given to him by Dale.
    await task('Check the attic unit', allDay(day), { assigneeUserId: w.member.id });
    await drain(w);

    const before = sent().length;
    await runDue(w, [tasksTodayKey(w.workspaceId)]);
    const [toDale] = pushesTo(daleToken, 'tasks_today', before);
    expect(toDale).toMatchObject({
      title: '2 tasks due today · 1 overdue',
      body: 'Send the invoice · Call Bob back · Order filters',
    });
    expect(dataOf(toDale!).path).toBe(`/app/w/${w.workspaceId}/tasks`);
    expect(dataOf(toDale!).collapseId).toBe(`tasks-today-${w.workspaceId}`);
    const [toMarco] = pushesTo(marcoToken, 'tasks_today', before);
    expect(toMarco).toMatchObject({ title: '1 task due today', body: 'Check the attic unit' });

    // Waiting again for the next 8 AM after this one.
    const next = await jobRow(tasksTodayKey(w.workspaceId));
    expect(next?.status).toBe('pending');
    expect(new Date(next!.run_at).getTime()).toBe(nextTasksTodayAt(at + 60_000, CHI));

    // Run again the same morning: nobody hears twice.
    await rows(
      admin(),
      sql`update app.scheduled_jobs set run_at = ${new Date(at).toISOString()}::timestamptz
          where kind = ${TASKS_TODAY_JOB} and dedupe_key = ${tasksTodayKey(w.workspaceId)}
            and status = 'pending'`,
    );
    const again = sent().length;
    await runDue(w, [tasksTodayKey(w.workspaceId)]);
    expect(pushesTo(daleToken, 'tasks_today', again)).toEqual([]);
    expect(pushesTo(marcoToken, 'tasks_today', again)).toEqual([]);
  });

  it('lists a person’s own tasks in the morning summary, and nobody else’s', async () => {
    // The summary runs as of now, so this one is due today as of now; the attic one is too when 8 AM is today.
    const today = localDateOf(Date.now(), CHI);
    await run(w, taskCreate, {
      workspaceId: w.workspaceId,
      title: 'Pick up the new thermostat',
      dueAt: new Date(localInstant(today, '00:00', CHI)).toISOString(),
      assigneeUserId: w.member.id,
    });
    await drain(w);
    const atticToday = localDateOf(nextTasksTodayAt(Date.now(), CHI), CHI) === today;
    const res = await post(w, '/test/attention/digest', { workspaceId: w.workspaceId });
    expect(res.statusCode, res.body).toBe(200);
    await drain(w);
    const toMarco = await waitForMail(
      w.member.email,
      atticToday ? '2 tasks to do' : '1 task to do',
    );
    expect(toMarco.text).toContain('Your tasks');
    expect(toMarco.text).toContain('Due today: Pick up the new thermostat');
    expect(toMarco.text).not.toContain('Send the invoice');
  });
});

describe('given a task', () => {
  it('emails the new assignee, but not someone who took it themselves', async () => {
    const { taskId } = await run(w, taskCreate, {
      workspaceId: w.workspaceId,
      title: 'Measure the Burroughs roof',
      notes: 'Bring the long ladder.',
    });
    await drain(w);
    // Dale made it for himself: no email.
    await pause(300);
    expect(
      (await mailTo(w.owner.email)).filter((m) => m.Subject.startsWith('Task for you')),
    ).toEqual([]);

    // Dale hands it to Marco: Marco hears by email.
    await run(w, taskUpdate, { workspaceId: w.workspaceId, taskId, assigneeUserId: w.member.id });
    await drain(w);
    const mail = await waitForMail(w.member.email, 'Task for you: Measure the Burroughs roof');
    expect(mail.text).toContain('gave you a task at');
    expect(mail.text).toContain('Notes: Bring the long ladder.');
    // The task itself, as its push opens it.
    expect(mail.text).toContain(`/app/w/${w.workspaceId}/tasks?task=${taskId}`);

    // Marco gives it back to Dale himself... and takes another for himself: only Dale's is emailed.
    await as(w.member, taskUpdate, {
      workspaceId: w.workspaceId,
      taskId,
      assigneeUserId: w.owner.id,
    });
    await as(w.member, taskCreate, {
      workspaceId: w.workspaceId,
      title: 'Marco’s own note',
      assigneeUserId: w.member.id,
    });
    await drain(w);
    await waitForMail(w.owner.email, 'Task for you: Measure the Burroughs roof');
    await pause(300);
    expect(
      (await mailTo(w.member.email)).filter((m) => m.Subject.includes('Marco’s own note')),
    ).toEqual([]);
  });

  it('sends nothing to someone who turned it off', async () => {
    await rows(
      admin(),
      sql`update app.users
          set settings = settings || ${JSON.stringify({ notifications: { taskAssignedEmail: false } })}::jsonb
          where id = ${w.member.id}`,
    );
    await run(w, taskCreate, {
      workspaceId: w.workspaceId,
      title: 'Quiet one for Marco',
      assigneeUserId: w.member.id,
    });
    await drain(w);
    await pause(500);
    expect(
      (await mailTo(w.member.email)).filter((m) => m.Subject.includes('Quiet one for Marco')),
    ).toEqual([]);
  });
});

describe('Remind me before its time', () => {
  it('pings once, an hour before, with Done and Open, and not again at the time', async () => {
    const due = new Date(Date.now() + 3 * 60 * 60_000);
    due.setSeconds(0, 0);
    const { taskId } = await run(w, taskCreate, {
      workspaceId: w.workspaceId,
      title: 'Call the inspector',
      dueAt: due.toISOString(),
      allDay: false,
      remindBeforeMinutes: 60,
    });
    const [row] = await rows<{ remind_before_minutes: number }>(
      admin(),
      sql`select remind_before_minutes from app.tasks where id = ${taskId}`,
    );
    expect(row?.remind_before_minutes).toBe(60);
    await drain(w);
    const early = due.getTime() - 60 * 60_000;
    const armed = await jobRow(taskDueKey(taskId));
    expect(new Date(armed!.run_at).getTime()).toBe(early);

    const before = sent().length;
    await runDue(w, [taskDueKey(taskId)]);
    const [ping] = pushesTo(daleToken, 'task_soon', before);
    expect(ping).toMatchObject({
      title: `Due ${whenFrom(due.getTime(), early, CHI)}`,
      body: 'Call the inspector',
    });
    expect(Object.keys(dataOf(ping!).commandIds)).toEqual(['task_done']);
    expect(pushesTo(daleToken, 'task_due', before)).toEqual([]);

    // Armed again for the time itself (as editing it after its early ping does): that says nothing more.
    await rows(
      admin(),
      sql`insert into app.scheduled_jobs (organization_id, workspace_id, kind, dedupe_key, run_at, payload)
          values (${w.organizationId}, ${w.workspaceId}, 'tasks.due', ${taskDueKey(taskId)},
            ${due.toISOString()}::timestamptz, ${JSON.stringify({ taskId })}::jsonb)`,
    );
    const later = sent().length;
    await runDue(w, [taskDueKey(taskId)]);
    expect(pushesTo(daleToken, 'task_due', later)).toEqual([]);
    expect(pushesTo(daleToken, 'task_soon', later)).toEqual([]);
  });

  it('pings at the time when its early moment had already gone', async () => {
    const due = new Date(Date.now() + 10 * 60_000);
    due.setSeconds(0, 0);
    const { taskId } = await run(w, taskCreate, {
      workspaceId: w.workspaceId,
      title: 'Move the van',
      dueAt: due.toISOString(),
      allDay: false,
      remindBeforeMinutes: 60,
    });
    await drain(w);
    const armed = await jobRow(taskDueKey(taskId));
    expect(new Date(armed!.run_at).getTime()).toBe(due.getTime());
    const before = sent().length;
    await runDue(w, [taskDueKey(taskId)]);
    const [ping] = pushesTo(daleToken, 'task_due', before);
    expect(ping).toMatchObject({ title: 'Reminder', body: 'Move the van' });
  });
});
