import { zonedParts, zonedTime } from '../calendar/engine/zoned';
import { zonePickLabel } from '../calendar/zone-pick';
import { firstName } from './list';
import { sendsWhen, zonedWhen } from './time';

/**
 * Send later, on an email (a customer, 1 Dec 2026: "maybe a delay where you tell it what time to send the email. My
 * ass sending emails at 1am"). The Send button's menu offers the next morning and afternoon where the business is,
 * Monday morning, or a date and time picked. Before 5 AM "morning" is this morning: written at 1 AM, it goes at 8.
 * The email waits in the conversation with when it goes, and Cancel puts its words back in the box.
 */
export interface SendLaterChoice {
  readonly key: 'morning' | 'afternoon' | 'monday';
  /** "Tomorrow morning". */
  readonly label: string;
  /** Beside it: "Wed 8:00 AM". */
  readonly when: string;
  readonly at: Date;
}

/** The hour "morning" and "afternoon" mean, where the business is. */
const MORNING = 8;
const AFTERNOON = 13;
/** Before this hour it's still last night: "morning" is this one. */
const STILL_NIGHT = 5;

export function sendLaterChoices(timeZone: string, now = new Date()): SendLaterChoice[] {
  const p = zonedParts(now, timeZone);
  const on = (days: number, hour: number) => {
    const d = new Date(Date.UTC(p.year, p.month - 1, p.day + days));
    return zonedTime(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), hour, 0, timeZone);
  };
  const early = p.hour < STILL_NIGHT;
  const first = early ? 0 : 1;
  const list: Omit<SendLaterChoice, 'when'>[] = [
    { key: 'morning', label: early ? 'This morning' : 'Tomorrow morning', at: on(first, MORNING) },
    {
      key: 'afternoon',
      label: early ? 'This afternoon' : 'Tomorrow afternoon',
      at: on(first, AFTERNOON),
    },
  ];
  // Monday morning, unless "morning" already is Monday's (written on a Sunday, or early on a Monday).
  const toMonday = (8 - p.weekday) % 7 || 7;
  const monday = early && p.weekday === 1 ? 0 : toMonday;
  if (monday !== first)
    list.push({ key: 'monday', label: 'Monday morning', at: on(monday, MORNING) });
  return list.map((c) => ({ ...c, when: zonedWhen(c.at, timeZone, now) }));
}

/** The soonest an email waits: anything nearer goes now. */
export const SEND_LATER_MIN_MS = 60_000;
/** The furthest ahead an email can wait. */
export const SEND_LATER_MAX_MS = 366 * 86_400_000;

/**
 * A date and time picked in the dialog ("2026-12-14", "08:30"), where the business is, as the moment it goes, or why
 * it can't: a time already gone, or more than a year ahead.
 */
export function pickedSendTime(
  date: string,
  time: string,
  timeZone: string,
  now = new Date(),
): { ok: true; at: Date } | { ok: false; error: string } {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) return { ok: false, error: SEND_LATER_WORDS.pickBoth };
  const at = zonedTime(
    Number(d[1]),
    Number(d[2]),
    Number(d[3]),
    Number(t[1]),
    Number(t[2]),
    timeZone,
  );
  if (at.getTime() < now.getTime() + SEND_LATER_MIN_MS)
    return { ok: false, error: SEND_LATER_WORDS.past };
  if (at.getTime() > now.getTime() + SEND_LATER_MAX_MS)
    return { ok: false, error: SEND_LATER_WORDS.tooFar };
  return { ok: true, at };
}

/**
 * A picked day and time moved on (the phone's steppers): `days` whole days, or `minutes` on the clock, the day turning
 * over past midnight. Plain calendar sums, with no time zone: the moment comes from `pickedSendTime`.
 */
export function stepSendTime(
  pick: { date: string; time: string },
  by: { days?: number; minutes?: number },
): { date: string; time: string } {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(pick.date);
  const t = /^(\d{1,2}):(\d{2})$/.exec(pick.time);
  if (!d || !t) return pick;
  const at = new Date(
    Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2])) +
      (by.days ?? 0) * 86_400_000 +
      (by.minutes ?? 0) * 60_000,
  );
  const two = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${at.getUTCFullYear()}-${two(at.getUTCMonth() + 1)}-${two(at.getUTCDate())}`,
    time: `${two(at.getUTCHours())}:${two(at.getUTCMinutes())}`,
  };
}

/** A picked day and time as the phone's steppers say them: "Thu, Dec 3" and "8:30 AM". */
export function sendTimeLabels(pick: { date: string; time: string }): {
  day: string;
  time: string;
} {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(pick.date);
  const t = /^(\d{1,2}):(\d{2})$/.exec(pick.time);
  if (!d || !t) return { day: pick.date, time: pick.time };
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const day = new Date(Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3])));
  const h = Number(t[1]);
  return {
    day: `${days[day.getUTCDay()]}, ${months[day.getUTCMonth()]} ${day.getUTCDate()}`,
    time: `${h % 12 || 12}:${t[2]} ${h < 12 ? 'AM' : 'PM'}`,
  };
}

/** The dialog's first answer: tomorrow, at 8:00 AM, where the business is. */
export function sendLaterStart(timeZone: string, now = new Date()): { date: string; time: string } {
  const at = sendLaterChoices(timeZone, now)[0]!.at;
  const p = zonedParts(at, timeZone);
  const two = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${p.year}-${two(p.month)}-${two(p.day)}`,
    time: `${two(p.hour)}:${two(p.minute)}`,
  };
}

export const SEND_LATER_WORDS = {
  menu: 'More ways to send',
  title: 'Send later',
  pick: 'Pick a date and time',
  date: 'Date',
  time: 'Time',
  /** Under the dialog's boxes: whose clock the time is on. */
  zone: (timeZone: string) => `Times are in ${zonePickLabel(timeZone)}, where your business is.`,
  schedule: 'Schedule send',
  pickBoth: 'Pick a date and a time.',
  past: 'That time has already passed. Pick a later one.',
  tooFar: 'Pick a time within the next year.',
  /** The toast once it's waiting. */
  scheduled: (who: string, at: string, timeZone: string, now = new Date()) =>
    `Your email to ${who} will go ${sendsWhen(at, timeZone, now)}.`,
  /** Under the email in the thread, while it waits. */
  line: (
    sentBy: { fullName: string } | null,
    at: string,
    timeZone: string,
    now = new Date(),
  ): string =>
    `${sentBy ? firstName(sentBy.fullName) : 'HandsFreeOS'} · Sends ${sendsWhen(at, timeZone, now)}`,
  cancel: 'Cancel send',
  /** The phone's steppers for a picked day and time, read aloud. */
  dayBefore: 'Day before',
  dayAfter: 'Next day',
  earlier: '30 minutes earlier',
  later: '30 minutes later',
  /** Cancelled: it didn't go, and its words are back in the message box. */
  cancelled: (files: number) =>
    files > 0
      ? 'Cancelled. Your words are back in the message box. Add the files again before you send it.'
      : 'Cancelled. Your words are back in the message box.',
} as const;
