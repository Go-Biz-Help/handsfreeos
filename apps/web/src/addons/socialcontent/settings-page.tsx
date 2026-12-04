'use client';
/**
 * Settings (docs/socialcontent.md, decisions 2, 9, 11 and 12): the networks studied, whose computer reads them,
 * whether it picks niches and creators on its own (decisions 29 to 31), whether the AI watches standout videos (off until someone turns it on, with the notice that it uses a lot more AI,
 * and a way to try it on a few videos first), when it reads on its own, and what that computer was asked to do lately.
 * Owners and admins (`socialcontent.manage`) change the first three; anyone who uses the add-on can stop work that
 * hasn't finished.
 */
import {
  CONTENT_NETWORK_INFO,
  CONTENT_NETWORKS,
  networkName,
  type ContentNetwork,
} from '@hfos/core/addons/socialcontent/networks';
import {
  CALENDAR,
  FACEBOOK_WHERE,
  isShortNetwork,
  PLAN_MODES,
  POSTING_NETWORKS,
  postsAWeek,
  SHORT_POSTS,
  type FacebookWhere,
  type NetworkPlan,
  type PostingNetwork,
} from '@hfos/core/addons/socialcontent/calendar';
import {
  DESIGN_FONT_FACES,
  DESIGN_FONTS,
  DESIGN_STYLES,
  PHOTO_STYLES,
  PLAIN_STYLES,
  type DesignStyle,
} from '@hfos/core/addons/socialcontent/design-names';
import { PICTURE_LOGO, type PictureLookInput } from '@hfos/core/addons/socialcontent/picture-look';
import { changesPostDays, type LearnedShown } from '@hfos/core/addons/socialcontent/schedule';
import {
  SOCIALCONTENT_WORDS as W,
  clockShown,
  daysAgo,
  learnedLine,
} from '@hfos/core/addons/socialcontent/words';
import { useState } from 'react';
import { X } from 'lucide-react';
import { ExtensionDownloadButton } from '@/components/extension-download-button';
import { PageHeader } from '@/components/shell/page-header';
import { askFirst, askFirstText } from '@/components/ui/ask-first';
import { Badge, type BadgeVariant } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input, Select } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { apiBrowser, unwrap } from '@/lib/api/client';
import { useLiveRefresh } from '@/lib/realtime/live-provider';
import { WorkFacts, workWhat } from './activity-card';
import type { Overview, Work } from './types';
import { useAct } from './use-act';

const STATE_BADGE: Record<Work['state'], BadgeVariant> = {
  waiting: 'gray',
  taken: 'pending',
  done: 'ok',
  failed: 'danger',
  stopped: 'gray',
};

export function SettingsPage({
  workspaceId,
  overview,
  myUserId,
}: {
  workspaceId: string;
  overview: Overview;
  myUserId: string;
}) {
  useLiveRefresh(['socialcontent_settings', 'socialcontent_work']);
  const { busy, act } = useAct();
  const api = apiBrowser();
  const { settings, mayManage } = overview;

  const save = (
    key: string,
    body: {
      networks?: ContentNetwork[];
      readerUserId?: string | null;
      watchVideos?: boolean;
      plan?: Partial<Record<PostingNetwork, Partial<NetworkPlan>>>;
      facebookPage?: string | null;
      facebookWhere?: FacebookWhere[];
      autoFill?: boolean;
      autoPick?: boolean;
      reviewPosts?: boolean;
      pictureLook?: PictureLookInput;
    },
    done: string = W.settings.saved,
  ) =>
    act(
      key,
      () =>
        api
          .POST('/v1/commands/socialcontent.settings.save', { body: { workspaceId, ...body } })
          .then(unwrap),
      done,
    );
  // A network's plan saved; when its posts a week changed, whether to update the calendar now, saying how the posts
  // waiting would move (the owner, 2 Dec: "there should be a prompt that asks do i want to update the calendar
  // immediately").
  const savePlan = async (n: PostingNetwork, change: Partial<NetworkPlan>) => {
    const saved = await save(`plan:${n}`, { plan: { [n]: change } });
    if (!saved || !changesPostDays(change)) return;
    const preview = await api
      .POST('/v1/queries/socialcontent.calendar.reshuffle_preview', {
        body: { workspaceId, networks: [n] },
      })
      .then(unwrap)
      // The plan saved; the Calendar still offers to update it when more posts wait than it has room for.
      .catch(() => null);
    const r = preview?.networks.find((x) => x.network === n);
    if (!r || r.moving === 0) return;
    const yes = await askFirst({
      title: W.reshuffle.askTitle,
      body: W.reshuffle.ask(networkName(n), r),
      yes: W.reshuffle.yes,
      no: W.reshuffle.no,
    });
    if (!yes) return;
    await act(
      'reshuffle',
      () =>
        api
          .POST('/v1/commands/socialcontent.calendar.reshuffle', {
            body: { workspaceId, networks: [n] },
          })
          .then(unwrap),
      (out) => W.reshuffle.done(out.moved),
    );
  };
  const watchOn = async (on: boolean) => {
    // The notice again before it's turned on: it uses a lot more AI.
    if (on && !(await askFirstText(`${W.watch.on}?\n\n${W.watch.cost}`))) return;
    void save('watch', { watchVideos: on }, W.settings.watchSaved(on));
  };
  const tryWatching = () =>
    act(
      'try',
      () =>
        api.POST('/v1/commands/socialcontent.watch.try', { body: { workspaceId } }).then(unwrap),
      (out) => W.watch.asked(out.asked),
    );
  const toggle = (n: ContentNetwork, on: boolean) => {
    const next = on ? [...settings.networks, n] : settings.networks.filter((x) => x !== n);
    if (next.length) void save(`network:${n}`, { networks: next });
  };
  const stop = (w: Work) =>
    act(
      `stop:${w.id}`,
      () =>
        api
          .POST('/v1/commands/socialcontent.work.stop', { body: { workspaceId, workId: w.id } })
          .then(unwrap),
      W.settings.stopped,
    );

  const reader = overview.readerIsMe
    ? W.settings.readerMine
    : settings.readerUserId
      ? W.settings.readerIs(settings.readerName)
      : W.settings.readerNone;

  return (
    <div data-testid="socialcontent-settings" className="space-y-5">
      <PageHeader title={W.settings.title} />

      <Card className="p-4 md:p-5">
        <h2 className="text-[15px] font-semibold">{W.settings.networks}</h2>
        <p className="mt-1 text-[13px] text-text-2">{W.settings.networksIntro}</p>
        <div className="mt-3 space-y-2.5">
          {CONTENT_NETWORKS.map((n) => {
            const ready = CONTENT_NETWORK_INFO[n].ready;
            const on = settings.networks.includes(n);
            return (
              <div key={n} className="flex items-center gap-2">
                <Checkbox
                  label={networkName(n)}
                  checked={on}
                  disabled={
                    !ready || !mayManage || busy !== null || (on && settings.networks.length === 1)
                  }
                  onChange={(e) => toggle(n, e.target.checked)}
                  className={ready ? undefined : 'text-text-3'}
                  data-testid={`socialcontent-network-${n}`}
                />
                {!ready ? <Badge>{W.settings.coming}</Badge> : null}
              </div>
            );
          })}
        </div>
        {!mayManage ? (
          <p className="mt-3 text-[12.5px] text-text-3">{W.settings.managersOnly}</p>
        ) : null}
      </Card>

      <Card className="p-4 md:p-5">
        <h2 className="text-[15px] font-semibold">{W.settings.reader}</h2>
        <p className="mt-1 text-[13px] text-text-2">{W.settings.readerIntro}</p>
        <p className="mt-3 text-[14px] font-medium" data-testid="socialcontent-reader">
          {reader}
        </p>
        {mayManage && (!overview.readerIsMe || settings.readerUserId) ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {!overview.readerIsMe ? (
              <Button
                size="sm"
                loading={busy === 'reader'}
                onClick={() => void save('reader', { readerUserId: myUserId })}
                data-testid="socialcontent-read-on-mine"
              >
                {W.settings.readOnMine}
              </Button>
            ) : null}
            {settings.readerUserId ? (
              <Button
                size="sm"
                variant="ghost"
                loading={busy === 'reader-off'}
                onClick={() => void save('reader-off', { readerUserId: null })}
              >
                {W.settings.readerStop}
              </Button>
            ) : null}
          </div>
        ) : null}
        {/* The extension's download, the same button as Social Outreach's, with its version and when it was last
            updated (docs/outreach.md, decision 189). */}
        <div className="mt-4">
          <ExtensionDownloadButton />
        </div>
        <p className="mt-3 text-[12.5px] text-text-3">{W.settings.extensionHow}</p>
        {!mayManage ? (
          <p className="mt-1 text-[12.5px] text-text-3">{W.settings.managersOnly}</p>
        ) : null}
      </Card>

      <Card className="p-4 md:p-5" data-testid="socialcontent-picking">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold">{W.settings.picking}</h2>
            <p className="mt-1 text-[13px] text-text-2">{W.settings.autoPickHint}</p>
          </div>
          <Switch
            checked={settings.autoPick}
            onChange={(on) => void save('pick', { autoPick: on }, W.settings.autoPickSaved(on))}
            label={W.settings.autoPick}
            disabled={!mayManage || (busy !== null && busy !== 'pick')}
            busy={busy === 'pick'}
            testId="socialcontent-auto-pick"
          />
        </div>
        {!mayManage ? (
          <p className="mt-3 text-[12.5px] text-text-3">{W.settings.managersOnly}</p>
        ) : null}
      </Card>

      <Card className="p-4 md:p-5" data-testid="socialcontent-watch">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold">{W.watch.title}</h2>
            <p className="mt-1 text-[13px] text-text-2">{W.watch.intro}</p>
          </div>
          <Switch
            checked={settings.watchVideos}
            onChange={watchOn}
            label={W.watch.on}
            disabled={!mayManage || (busy !== null && busy !== 'watch')}
            busy={busy === 'watch'}
            testId="socialcontent-watch-on"
          />
        </div>
        <p className="mt-3 rounded-card bg-warning-soft p-3 text-[13px] leading-[1.5] text-warning-text">
          {W.watch.cost}
        </p>
        {mayManage ? (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            <Button
              size="sm"
              variant="secondary"
              loading={busy === 'try'}
              disabled={busy !== null && busy !== 'try'}
              onClick={() => void tryWatching()}
              data-testid="socialcontent-watch-try"
            >
              {W.watch.tryIt}
            </Button>
            <span className="text-[12.5px] text-text-3">{W.watch.tryHint}</span>
          </div>
        ) : (
          <p className="mt-3 text-[12.5px] text-text-3">{W.settings.managersOnly}</p>
        )}
      </Card>

      <Card className="p-4 md:p-5">
        <p className="text-[13.5px] text-text-2">{W.settings.schedule}</p>
      </Card>

      <PostingCard
        settings={settings}
        learned={overview.learned}
        mayManage={mayManage}
        busy={busy}
        onPlan={(n, change) => void savePlan(n, change)}
        onSave={(key, body) =>
          void save(
            key,
            body,
            body.reviewPosts !== undefined
              ? W.settings.reviewPostsSaved(body.reviewPosts)
              : body.autoFill === undefined
                ? W.settings.saved
                : body.autoFill
                  ? W.calendar.fillStarted
                  : W.calendar.fillStopped,
          )
        }
      />

      <PictureLookCard
        settings={settings}
        mayManage={mayManage}
        busy={busy}
        onSave={(key, pictureLook) => void save(key, { pictureLook }, W.settings.look.saved)}
      />

      <Card className="p-4 md:p-5" data-testid="socialcontent-work">
        <h2 className="text-[15px] font-semibold">{W.settings.doing}</h2>
        <p className="mt-1 text-[13px] text-text-2">
          {W.settings.waiting(overview.counts.waiting)}
        </p>
        {overview.work.length === 0 ? (
          <p className="mt-3 text-[13.5px] text-text-2">{W.settings.noWork}</p>
        ) : (
          <ul className="mt-2">
            {overview.work.map((w) => (
              <WorkRow
                key={w.id}
                work={w}
                stopping={busy === `stop:${w.id}`}
                onStop={() => void stop(w)}
              />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function WorkRow({
  work: w,
  stopping,
  onStop,
}: {
  work: Work;
  stopping: boolean;
  onStop: () => void;
}) {
  const what = workWhat(w);
  // Its progress says it better, where it has one.
  const done =
    w.state === 'done' && w.doneCount !== null && !w.progress
      ? w.kind === 'find'
        ? W.work.found(w.doneCount)
        : w.kind === 'posts'
          ? W.work.read(w.doneCount)
          : null
      : null;
  const facts = [
    W.work.askedFor[w.askedFor],
    daysAgo(w.finishedAt ?? w.takenAt ?? w.createdAt),
    done,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li
      className="flex flex-wrap items-center gap-2 border-b border-border py-2.5 last:border-b-0"
      data-testid={`socialcontent-work-${w.id}`}
    >
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] text-text">{what}</div>
        <div className="text-[12.5px] text-text-3">{facts}</div>
        <WorkFacts work={w} />
        {w.state === 'failed' && w.failure ? (
          <div className="mt-0.5 text-[12.5px] text-danger-text">{w.failure}</div>
        ) : null}
      </div>
      <Badge variant={STATE_BADGE[w.state]}>{W.work.states[w.state]}</Badge>
      {w.state === 'waiting' || w.state === 'taken' ? (
        <Button size="sm" variant="ghost" loading={stopping} onClick={onStop}>
          {W.settings.stop}
        </Button>
      ) : null}
    </li>
  );
}

/** Every half hour of the day, as I pick's times are picked (the phone's post screen picks the same). */
const HALF_HOURS = Array.from(
  { length: 48 },
  (_, k) => `${String(Math.floor(k / 2)).padStart(2, '0')}:${k % 2 ? '30' : '00'}`,
);
const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);

/**
 * One network's plan (decisions 21, 22 and 24): AI picks (how many a week, the most a day, the hours it posts
 * between, and what it learned) or I pick (the times on each weekday, up to 3 a day).
 */
function PlanRow({
  network,
  plan,
  learned,
  off,
  onChange,
}: {
  network: PostingNetwork;
  plan: NetworkPlan;
  learned: LearnedShown | undefined;
  off: boolean;
  onChange: (change: Partial<NetworkPlan>) => void;
}) {
  const name = networkName(network);
  const S = W.settings;
  const setDay = (d: number, times: string[]) =>
    onChange({ week: plan.week.map((t, k) => (k === d ? [...times].sort() : t)) });
  // More a week than the most a day allows: the most a day goes up with it.
  const setPerWeek = (perWeek: number) =>
    onChange(
      plan.perDay !== null && perWeek > 7 * plan.perDay
        ? { perWeek, perDay: Math.ceil(perWeek / 7) }
        : { perWeek },
    );
  return (
    <div
      className="rounded-[10px] border border-border p-3"
      data-testid={`socialcontent-plan-${network}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13.5px] font-medium">{name}</span>
        <Segmented
          value={plan.mode}
          onChange={(mode) => {
            if (mode !== plan.mode) onChange({ mode });
          }}
          ariaLabel={S.modeFor(name)}
          options={PLAN_MODES.map((m) => ({
            value: m,
            label: S.modes[m],
            disabled: off,
            testId: `socialcontent-plan-${network}-${m}`,
          }))}
        />
      </div>
      <p className="mt-1 text-[12.5px] text-text-3">{S.modeHints[plan.mode]}</p>
      {isShortNetwork(network) && postsAWeek(plan) === 0 ? (
        <div
          className="mt-2 flex flex-wrap items-center gap-2"
          data-testid={`socialcontent-plan-${network}-off`}
        >
          <p className="min-w-0 flex-1 text-[12.5px] text-text-2">
            {S.shortOff(name, SHORT_POSTS.suggestedPerWeek)}
          </p>
          <Button
            size="sm"
            variant="secondary"
            disabled={off}
            data-testid={`socialcontent-plan-${network}-on`}
            onClick={() => onChange({ mode: 'ai', perWeek: SHORT_POSTS.suggestedPerWeek })}
          >
            {S.shortOn(SHORT_POSTS.suggestedPerWeek)}
          </Button>
        </div>
      ) : null}
      {plan.mode === 'ai' ? (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Select
              selectSize="sm"
              className="w-[130px]"
              value={plan.perWeek}
              disabled={off}
              aria-label={S.perWeek(name)}
              onChange={(e) => setPerWeek(Number(e.target.value))}
            >
              {Array.from({ length: CALENDAR.perWeekMost + 1 }, (_, k) => (
                <option key={k} value={k}>
                  {S.perWeekOption(k)}
                </option>
              ))}
            </Select>
            {plan.perWeek > 0 ? (
              <>
                <Select
                  selectSize="sm"
                  className="w-[160px]"
                  value={plan.perDay ?? ''}
                  disabled={off}
                  aria-label={S.perDay(name)}
                  onChange={(e) =>
                    onChange({ perDay: e.target.value ? Number(e.target.value) : null })
                  }
                >
                  {plan.perWeek <= 7 * CALENDAR.perDayMost ? (
                    <option value="">{S.perDayOption(null)}</option>
                  ) : null}
                  {Array.from({ length: CALENDAR.perDayMost }, (_, k) => k + 1)
                    .filter((k) => plan.perWeek <= 7 * k)
                    .map((k) => (
                      <option key={k} value={k}>
                        {S.perDayOption(k)}
                      </option>
                    ))}
                </Select>
                <span className="text-[13px] text-text-3">{S.between}</span>
                <Select
                  selectSize="sm"
                  className="w-[110px]"
                  value={plan.from}
                  disabled={off}
                  aria-label={S.fromFor(name)}
                  onChange={(e) => onChange({ from: e.target.value })}
                >
                  {(HOURS.includes(plan.from) ? HOURS : [plan.from, ...HOURS])
                    .filter((h) => h < plan.to)
                    .map((h) => (
                      <option key={h} value={h}>
                        {clockShown(h)}
                      </option>
                    ))}
                </Select>
                <span className="text-[13px] text-text-3">{S.and}</span>
                <Select
                  selectSize="sm"
                  className="w-[110px]"
                  value={plan.to}
                  disabled={off}
                  aria-label={S.toFor(name)}
                  onChange={(e) => onChange({ to: e.target.value })}
                >
                  {(HOURS.includes(plan.to) ? HOURS : [...HOURS, plan.to])
                    .filter((h) => h > plan.from)
                    .map((h) => (
                      <option key={h} value={h}>
                        {clockShown(h)}
                      </option>
                    ))}
                </Select>
              </>
            ) : null}
          </div>
          {plan.perWeek > 0 && learned ? (
            <p
              className="mt-1.5 text-[12.5px] text-text-2"
              data-testid={`socialcontent-learned-${network}`}
            >
              {learnedLine(learned, plan.time)}
            </p>
          ) : null}
        </>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {S.days.map((day, d) => {
            const times = plan.week[d] ?? [];
            return (
              <li key={day} className="flex flex-wrap items-center gap-1.5">
                <span className="w-10 text-[13px] text-text-2">{day}</span>
                {times.length === 0 ? (
                  <span className="text-[12.5px] text-text-3">{S.noTimes}</span>
                ) : null}
                {times.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-card-2 py-0.5 pl-2 pr-1 text-[12.5px]"
                  >
                    {clockShown(t)}
                    <button
                      type="button"
                      className="rounded-full p-0.5 text-text-3 hover:text-text disabled:opacity-50"
                      aria-label={S.removeTime(day, clockShown(t))}
                      disabled={off}
                      onClick={() =>
                        setDay(
                          d,
                          times.filter((x) => x !== t),
                        )
                      }
                    >
                      <X className="h-3 w-3" aria-hidden />
                    </button>
                  </span>
                ))}
                {times.length < CALENDAR.perDayMost ? (
                  <Select
                    selectSize="sm"
                    className="w-[130px]"
                    value=""
                    disabled={off}
                    aria-label={S.addTimeFor(day)}
                    onChange={(e) => {
                      if (e.target.value) setDay(d, [...times, e.target.value]);
                    }}
                  >
                    <option value="">{S.addTime}</option>
                    {HALF_HOURS.filter((h) => !times.includes(h)).map((h) => (
                      <option key={h} value={h}>
                        {clockShown(h)}
                      </option>
                    ))}
                  </Select>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * Posting (decisions 17, 18 and 21 to 27): the calendar's plan, whether it fills on its own (the owner's switch, 11 Nov),
 * whether new 5-star reviews become posts (4 Dec), the business's Facebook Page, and where Facebook posts go. A change to how many posts a week asks whether to update the
 * calendar now (the owner, 2 Dec).
 */
function PostingCard({
  settings,
  learned,
  mayManage,
  busy,
  onPlan,
  onSave,
}: {
  settings: Overview['settings'];
  learned: Overview['learned'];
  mayManage: boolean;
  busy: string | null;
  /** Only what changes is sent: the server keeps the rest of the network's plan (and checks it). */
  onPlan: (network: PostingNetwork, change: Partial<NetworkPlan>) => void;
  onSave: (
    key: string,
    body: {
      facebookPage?: string | null;
      facebookWhere?: FacebookWhere[];
      autoFill?: boolean;
      reviewPosts?: boolean;
    },
  ) => void;
}) {
  const [page, setPage] = useState(settings.facebookPage ?? '');
  const off = !mayManage || busy !== null;
  const where = (w: FacebookWhere, on: boolean) => {
    const next = on
      ? [...settings.facebookWhere, w]
      : settings.facebookWhere.filter((x) => x !== w);
    if (next.length) onSave(`where:${w}`, { facebookWhere: next });
  };
  return (
    <Card className="p-4 md:p-5" data-testid="socialcontent-posting">
      <h2 className="text-[15px] font-semibold">{W.settings.posting}</h2>
      <p className="mt-1 text-[13px] text-text-2">{W.settings.postingIntro}</p>
      <div className="mt-3 flex items-start gap-3" data-testid="socialcontent-auto-fill-row">
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-medium">{W.calendar.autoFill}</div>
          <p className="mt-0.5 text-[12.5px] text-text-3">{W.calendar.autoFillHint}</p>
        </div>
        <Switch
          checked={settings.autoFill}
          onChange={(on) => onSave('autoFill', { autoFill: on })}
          label={W.calendar.autoFill}
          disabled={!mayManage || (busy !== null && busy !== 'autoFill')}
          busy={busy === 'autoFill'}
          testId="socialcontent-auto-fill"
        />
      </div>
      <div className="mt-3 flex items-start gap-3" data-testid="socialcontent-review-posts-row">
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-medium">{W.settings.reviewPosts}</div>
          <p className="mt-0.5 text-[12.5px] text-text-3">{W.settings.reviewPostsHint}</p>
        </div>
        <Switch
          checked={settings.reviewPosts}
          onChange={(on) => onSave('reviewPosts', { reviewPosts: on })}
          label={W.settings.reviewPosts}
          disabled={!mayManage || (busy !== null && busy !== 'reviewPosts')}
          busy={busy === 'reviewPosts'}
          testId="socialcontent-review-posts"
        />
      </div>
      <div className="mt-3 space-y-2.5">
        {POSTING_NETWORKS.map((n) => (
          <PlanRow
            key={n}
            network={n}
            plan={settings.plan[n]}
            learned={learned?.[n]}
            off={off}
            onChange={(change) => onPlan(n, change)}
          />
        ))}
      </div>
      <div className="mt-4">
        <div className="text-[13.5px] font-medium">{W.settings.facebookPage}</div>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <Input
            inputSize="sm"
            className="min-w-0 flex-1"
            value={page}
            placeholder="https://www.facebook.com/yourpage"
            disabled={!mayManage}
            onChange={(e) => setPage(e.target.value)}
          />
          <Button
            size="sm"
            variant="secondary"
            loading={busy === 'page'}
            disabled={off || page.trim() === (settings.facebookPage ?? '')}
            onClick={() => onSave('page', { facebookPage: page.trim() || null })}
          >
            {W.settings.savePage}
          </Button>
        </div>
      </div>
      <div className="mt-4">
        <div className="text-[13.5px] font-medium">{W.settings.facebookWhere}</div>
        <div className="mt-1.5 flex flex-wrap gap-4">
          {FACEBOOK_WHERE.map((w) => (
            <Checkbox
              key={w}
              label={W.post.facebookWhereOptions[w]}
              checked={settings.facebookWhere.includes(w)}
              disabled={
                off || (settings.facebookWhere.includes(w) && settings.facebookWhere.length === 1)
              }
              onChange={(e) => where(w, e.target.checked)}
            />
          ))}
        </div>
      </div>
      {!mayManage ? (
        <p className="mt-3 text-[12.5px] text-text-3">{W.settings.managersOnly}</p>
      ) : null}
    </Card>
  );
}

/**
 * How its pictures look (design tools, part 6; docs/socialcontent.md, "How your pictures look"): the brand kit's logo on
 * every page, the last only, or never; the fonts, like the brand kit or picked; and the layouts, all or picked. Each
 * change saves at once, like the rest of Settings. A list it couldn't design with can't be picked: the last plain
 * layout and the last photo layout can't be unticked.
 */
function PictureLookCard({
  settings,
  mayManage,
  busy,
  onSave,
}: {
  settings: Overview['settings'];
  mayManage: boolean;
  busy: string | null;
  onSave: (key: string, change: PictureLookInput) => void;
}) {
  const L = W.settings.look;
  const look = settings.pictureLook;
  const kit = settings.kit;
  const off = !mayManage || busy !== null;
  // Every layout ticked is kept as all of them, so picking shows here until it's switched back.
  const [pickingLayouts, setPickingLayouts] = useState(look.layouts !== null);
  const fonts = look.fonts ?? [];
  const layouts = look.layouts ?? [...DESIGN_STYLES];
  const kitFace = DESIGN_FONT_FACES[kit.fontAs ?? 'modern'];
  const tickFont = (f: (typeof DESIGN_FONTS)[number], on: boolean) => {
    const next = on ? [...fonts, f] : fonts.filter((x) => x !== f);
    if (next.length) onSave(`font:${f}`, { fonts: next });
  };
  const lastOfKind = (l: DesignStyle) => {
    const kind = PHOTO_STYLES.includes(l) ? PHOTO_STYLES : PLAIN_STYLES;
    return kind.includes(l) && layouts.filter((x) => kind.includes(x)).length === 1;
  };
  const tickLayout = (l: DesignStyle, on: boolean) =>
    onSave(`layout:${l}`, {
      layouts: on ? [...layouts, l] : layouts.filter((x) => x !== l),
    });
  return (
    <Card className="p-4 md:p-5" data-testid="socialcontent-picture-look">
      <h2 className="text-[15px] font-semibold">{L.title}</h2>
      <p className="mt-1 text-[13px] text-text-2">{L.intro}</p>

      <div className="mt-4">
        <div className="text-[13.5px] font-medium">{L.logo}</div>
        <Segmented
          className="mt-1.5"
          value={look.logo}
          ariaLabel={L.logo}
          onChange={(logo) => {
            if (!off && logo !== look.logo) onSave('logo', { logo });
          }}
          options={PICTURE_LOGO.map((v) => ({
            value: v,
            label: L.logoOptions[v],
            disabled: off,
            testId: `socialcontent-picture-logo-${v}`,
          }))}
        />
        <p
          className="mt-1.5 text-[12.5px] text-text-3"
          data-testid="socialcontent-picture-logo-hint"
        >
          {kit.logo ? L.logoHint : L.noLogo}
        </p>
      </div>

      <div className="mt-4">
        <div className="text-[13.5px] font-medium">{L.fonts}</div>
        <Segmented
          className="mt-1.5"
          value={look.fonts ? 'picked' : 'kit'}
          ariaLabel={L.fonts}
          onChange={(v) => {
            if (off) return;
            if (v === 'kit' && look.fonts) onSave('fonts', { fonts: null });
            if (v === 'picked' && !look.fonts)
              onSave('fonts', { fonts: kit.fontAs ? [kit.fontAs] : [...DESIGN_FONTS] });
          }}
          options={[
            {
              value: 'kit',
              label: L.fontsKit,
              disabled: off,
              testId: 'socialcontent-picture-fonts-kit',
            },
            {
              value: 'picked',
              label: L.fontsPicked,
              disabled: off,
              testId: 'socialcontent-picture-fonts-picked',
            },
          ]}
        />
        {look.fonts ? (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
            {DESIGN_FONTS.map((f) => (
              <Checkbox
                key={f}
                label={DESIGN_FONT_FACES[f]}
                checked={fonts.includes(f)}
                disabled={off || (fonts.includes(f) && fonts.length === 1)}
                onChange={(e) => tickFont(f, e.target.checked)}
                data-testid={`socialcontent-picture-font-${f}`}
              />
            ))}
          </div>
        ) : (
          <p
            className="mt-1.5 text-[12.5px] text-text-3"
            data-testid="socialcontent-picture-kit-font"
          >
            {L.kitFont(kit.font, kitFace)}
          </p>
        )}
      </div>

      <div className="mt-4">
        <div className="text-[13.5px] font-medium">{L.layouts}</div>
        <Segmented
          className="mt-1.5"
          value={pickingLayouts ? 'picked' : 'all'}
          ariaLabel={L.layouts}
          onChange={(v) => {
            if (off) return;
            setPickingLayouts(v === 'picked');
            if (v === 'all' && look.layouts) onSave('layouts', { layouts: null });
          }}
          options={[
            {
              value: 'all',
              label: L.layoutsAll,
              disabled: off,
              testId: 'socialcontent-picture-layouts-all',
            },
            {
              value: 'picked',
              label: L.layoutsPicked,
              disabled: off,
              testId: 'socialcontent-picture-layouts-picked',
            },
          ]}
        />
        {pickingLayouts ? (
          <>
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
              {DESIGN_STYLES.map((l) => (
                <Checkbox
                  key={l}
                  label={L.layoutNames[l]}
                  checked={layouts.includes(l)}
                  disabled={off || (layouts.includes(l) && lastOfKind(l))}
                  onChange={(e) => tickLayout(l, e.target.checked)}
                  data-testid={`socialcontent-picture-layout-${l}`}
                />
              ))}
            </div>
            <p className="mt-1.5 text-[12.5px] text-text-3">{L.layoutsHint}</p>
          </>
        ) : null}
      </div>
      {!mayManage ? (
        <p className="mt-3 text-[12.5px] text-text-3">{W.settings.managersOnly}</p>
      ) : null}
    </Card>
  );
}
