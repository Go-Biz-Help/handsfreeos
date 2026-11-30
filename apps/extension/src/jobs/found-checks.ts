/**
 * Checking the people found by topic on Instagram, LinkedIn and Alignable (docs/outreach.md, decision 92), once a day
 * while the extension works on its own there, last of the day's jobs: the writers of good posts, who liked or reacted
 * to them and who commented, the businesses an Alignable search showed and the members of its groups. HandsFreeOS says
 * who's next (writers first, then commenters, likers, members and search results; a post asking for what the business
 * offers first, then the newest) and how many today has room for: the business's found checks a day (decision 116,
 * 10 to 100, starting at 30; half on training wheels or for a week after a warning), on LinkedIn inside its 40 profiles
 * read, and none while the good fits waiting for their like are two days of likes or more. Past one ask's 40 it asks
 * again for the rest. The extension opens each one's page in a window of its own,
 * checks it's theirs, reads it as that network's checks read people (the network's `read`), and sends those lines for
 * the AI's found check (`outreach.check.look`, which HandsFreeOS marks `found`). Only a good check puts them on Today.
 * Nothing is pressed. It goes at a person's pace, 15 to 30 seconds between people (a minute or two on LinkedIn, a few at
 * a time: its runner asks for a batch, and the rest of the day's room comes back `again`, decision 184), and stops for
 * the day on any warning. Each network's runner calls it as `jobs/partners.ts`'s `checkPartners` is called, with its
 * own reader.
 */
import { checkPaceOf } from '@hfos/core/addons/outreach/checks';
import { FINDS_NEXT_MOST, FOUND_CHECKS } from '@hfos/core/addons/outreach/finds';
import { NETWORKS, type Platform } from '@hfos/core/addons/outreach/networks';
import { LOOKUP_LINES } from '@hfos/core/addons/outreach/today';
import type { CheckLookInput, CheckLooked, FindsNext, HfosAnswer } from '../hfos/messages';
import { line } from '../networks/facebook/lookup';
import { counted } from '../words';
import type { ReadThem, Who } from './checks';
import { paced, pause, valueOf, type Job, type JobEnd } from './job';

/** Between people, a steady pace like a person's, as the checks of friends go on that network (LinkedIn's slower). */
const paceOf = (platform: Platform) => {
  const [least, most] = checkPaceOf(platform);
  return [least * 1000, most * 1000] as const;
};

/** What a page of someone's is called on each network, for "Instagram didn’t show 2 accounts". */
const PAGE: Readonly<Record<Platform, string>> = {
  facebook: 'profile',
  linkedin: 'profile',
  instagram: 'account',
  alignable: 'business page',
  threads: 'profile',
  x: 'profile',
};

/** How a network's found checks go: its network, and how its checks read someone's page. */
export interface FoundChecksOn {
  readonly platform: Platform;
  readonly read: (job: Job, who: Who) => Promise<ReadThem>;
}

/** The most it checks in a day: the most a business may set, which HandsFreeOS cuts to the day's room. */
export const FOUND_DAY_MOST = FOUND_CHECKS.most;

/** How it went, in words for the person. */
function summary(sent: number, missing: number, platform: Platform, skipped = 0): string {
  const parts = [`Checked ${counted(sent, 'person', 'people')} found by topic for the AI.`];
  if (missing)
    parts.push(`${NETWORKS[platform].name} didn’t show ${counted(missing, PAGE[platform])}.`);
  if (skipped)
    parts.push(
      `HandsFreeOS couldn’t take ${counted(skipped, 'person’s page', 'people’s pages')}, so it went on to the next.`,
    );
  if (sent) parts.push('The good fits come onto Today once it has read them.');
  return parts.join(' ');
}

/** What a network's reader gave, as HandsFreeOS takes it: each line cut short, none blank or twice, a check's worth. */
export const linesToSend = (lines: readonly string[]): string[] =>
  [...new Set(lines.map((l) => line(l)).filter(Boolean))].slice(0, LOOKUP_LINES);

/**
 * HandsFreeOS turned one person's look away as it was sent, not the job: a line it couldn't take, or someone no longer
 * kept. Anything else (the sign-in ended, Social Outreach turned off, HandsFreeOS out of reach) still ends the job.
 */
const turnedAway = (answer: HfosAnswer<CheckLooked>): boolean =>
  !answer.ok &&
  answer.problem.rule === null &&
  (answer.problem.status === 400 || answer.problem.status === 404);

/** The line when nobody's listed: today's all checked, or nobody found waits for a check. */
function noneLine(next: FindsNext, platform: Platform): string {
  const name = NETWORKS[platform].name;
  if (next.perDay > 0 && next.today >= next.perDay)
    return `That’s today’s ${next.perDay.toLocaleString()} people found on ${name}. It carries on tomorrow.`;
  return `Nobody found on ${name} waits for a check, or the good fits found wait for their likes first.`;
}

/**
 * Checks the next people found by topic on a network, up to `most` and today's room there, each read by `on.read`
 * (`readThemOnInstagram`, `readThemOnLinkedIn`, `readThemOnAlignable`). Someone the network didn't show is sent as
 * missing, and tried again in a week. Someone whose look HandsFreeOS turns away is sent again as missing and passed
 * over, so the rest are still checked: once, one turned away ended the whole job and stayed first in line, and Threads'
 * found checks never got past them (29 Nov 2026). A batch smaller than a day's that filled, with today's room left,
 * comes back `again` for its next batch later.
 */
export async function checkFound(
  job: Job,
  on: FoundChecksOn,
  most: number = FOUND_DAY_MOST,
): Promise<JobEnd> {
  const name = NETWORKS[on.platform].name;
  const pace = paceOf(on.platform);
  let sent = 0;
  let missing = 0;
  let asked = 0;
  // Passed over this time, so a later ask in the same run doesn't read them again.
  const skipped = new Set<string>();
  const said = () => summary(sent, missing, on.platform, skipped.size);
  let last: FindsNext | null = null;
  // One ask takes up to 40: past it, it asks again for the rest of the day's room, till an ask comes back short.
  for (let left = Math.max(1, most); left > 0;) {
    const ask = Math.max(1, Math.min(left, FINDS_NEXT_MOST));
    job.progress('Asking HandsFreeOS who of the people found to check…');
    const next = valueOf(
      await job.hfos({
        type: 'hfos-finds-next',
        input: { workspaceId: job.businessId, platform: on.platform, most: ask },
      }),
    );
    if (!next.people.length) {
      if (!asked) return { line: noneLine(next, on.platform), warned: false };
      break;
    }
    last = next;
    const before = asked;
    for (const who of next.people) {
      if (skipped.has(who.profileId)) continue;
      if (job.stopped()) return { line: `Stopped. ${said()}`, warned: false };
      if (asked > 0) {
        job.progress(
          `Checked ${counted(sent, 'person', 'people')} found. Waiting a moment before the next…`,
        );
        await pause(paced(pace));
        if (job.stopped()) return { line: `Stopped. ${said()}`, warned: false };
      }
      asked++;
      job.progress(`${asked} of ${before + next.people.length}: reading ${who.name}’s ${name}…`);
      let read: ReadThem;
      try {
        read = await on.read(job, who);
      } catch {
        // The network went elsewhere: tried again in a week.
        read = { lines: [], missing: true, followers: null };
      }
      if ('end' in read) return { ...read.end, line: `${read.end.line} ${said()}` };
      const look = (input: CheckLookInput) => job.hfos({ type: 'hfos-check-look', input });
      const answer = await look({
        workspaceId: job.businessId,
        profileId: who.profileId,
        lines: linesToSend(read.lines),
        missing: read.missing,
        ...(read.seen ? { seen: read.seen } : {}),
      });
      if (turnedAway(answer)) {
        // Sent again as not shown, so they're tried another week rather than first in line each time.
        const again = await look({
          workspaceId: job.businessId,
          profileId: who.profileId,
          lines: [],
          missing: true,
        });
        if (!turnedAway(again)) valueOf(again);
        skipped.add(who.profileId);
        continue;
      }
      valueOf(answer);
      if (read.missing) missing++;
      else sent++;
    }
    if (next.people.length < ask) break;
    left -= next.people.length;
  }
  const more =
    most < FOUND_DAY_MOST && asked >= most && last && last.today + last.people.length < last.perDay;
  return {
    line: `Done. ${said()}`,
    warned: false,
    ...(more ? { again: true } : {}),
  };
}
