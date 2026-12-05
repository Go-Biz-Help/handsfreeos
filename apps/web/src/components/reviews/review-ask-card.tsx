'use client';
/**
 * Reviews → Ask for reviews (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 2): whether customers are asked on their
 * own, after which moments, how long after and with a reminder; how the last 30 days went; and the newest asks.
 *
 * Each change saves the moment it's made, as a switch does. Every ask opens the business's own review page, where
 * Google is offered to everyone whatever stars they pick (the owner's pick, 2026-12-04).
 */
import {
  REVIEW_ASK_AFTER_THANK_YOU_MINUTES,
  REVIEW_ASK_DELAYS,
  REVIEW_ASK_GAP_DAYS,
  REVIEW_ASK_MOMENT_WORDS,
  REVIEW_ASK_REMINDER_DAYS,
  REVIEW_ASK_SOURCE_WORDS,
  reviewAskDelayWords,
  reviewAskStatusWords,
  settingEntry,
  settingHref,
  type ReviewAskMomentName,
  type ReviewAskSettingsShape,
} from '@hfos/core';
import { Send } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useBusinessZone } from '@/components/shell/workspace-shell';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { ReviewAskGetOut } from '@/lib/api/types';

const MOMENTS = Object.keys(REVIEW_ASK_MOMENT_WORDS) as ReviewAskMomentName[];

export function ReviewAskCard({
  workspaceId,
  asks,
  canManage,
}: {
  workspaceId: string;
  asks: ReviewAskGetOut;
  canManage: boolean;
}) {
  const zone = useBusinessZone();
  const [settings, setSettings] = useState<ReviewAskSettingsShape>(asks.settings);
  const [saving, setSaving] = useState(false);
  // Saves still on their way: a page that arrives meanwhile was read before them, so it can't undo a tick.
  const inFlight = useRef(0);
  // A teammate's change, or the Assistant's, arrives with the page.
  useEffect(() => {
    if (inFlight.current === 0) setSettings(asks.settings);
  }, [asks.settings]);

  // Nothing else on the page reads these, so a save doesn't reload it: a reload started by one change could land
  // after the next and put the box back the way it was.
  async function save(next: ReviewAskSettingsShape) {
    const before = settings;
    setSettings(next);
    setSaving(true);
    inFlight.current += 1;
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/review_ask.save_settings', {
          body: { workspaceId, settings: next },
        }),
      );
    } catch (e) {
      setSettings(before);
      toast.error(errorMessage(e));
    } finally {
      inFlight.current -= 1;
      setSaving(false);
    }
  }

  const delays = REVIEW_ASK_DELAYS.some((d) => d.minutes === settings.delayMinutes)
    ? REVIEW_ASK_DELAYS
    : [
        ...REVIEW_ASK_DELAYS,
        { minutes: settings.delayMinutes, label: reviewAskDelayWords(settings.delayMinutes) },
      ];
  const afterJob = settings.moments.includes('appointment_completed');
  const thankYouHref = `/app/w/${workspaceId}/settings/automations`;
  const siteEntry = settingEntry('calendars.booking_site');
  const siteHref = siteEntry
    ? settingHref(workspaceId, siteEntry)
    : `/app/w/${workspaceId}/settings`;
  const { sent, opened, reviewed } = asks.last30;

  return (
    <Card className="space-y-4 p-4" data-testid="review-ask-card">
      <div className="flex items-start gap-3">
        <Send className="mt-0.5 size-5 shrink-0 text-text-3" strokeWidth={1.75} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-medium text-text">Ask for reviews</h2>
          <p className="mt-0.5 text-[12.5px] text-text-3">
            Customers get a text, or an email if they can’t get texts, with their own link to your
            review page. Never the same customer twice in {REVIEW_ASK_GAP_DAYS} days, and never
            someone who already left a review.
          </p>
        </div>
        <Switch
          checked={settings.on}
          onChange={(on) => void save({ ...settings, on })}
          label="Ask customers for reviews on their own"
          disabled={!canManage || asks.blocked !== null}
          busy={saving}
          testId="review-ask-on"
        />
      </div>

      {asks.blocked === 'no_review_page' ? (
        <p className="text-[13px] text-text-2" data-testid="review-ask-blocked">
          Your pages need a web address first, because the link goes to your review page. Set one in{' '}
          <Link href={siteHref} className="font-medium text-accent-text">
            Settings → Calendars → Booking site
          </Link>
          .
        </p>
      ) : null}

      {settings.on || !canManage ? (
        <div className="space-y-3 border-t border-border pt-3">
          <fieldset className="space-y-2" disabled={!canManage || saving}>
            <legend className="mb-1 text-[13px] font-medium text-text">Ask after</legend>
            {MOMENTS.map((m) => (
              <Checkbox
                key={m}
                label={REVIEW_ASK_MOMENT_WORDS[m]}
                checked={settings.moments.includes(m)}
                data-testid={`review-ask-moment-${m}`}
                onChange={(e) =>
                  void save({
                    ...settings,
                    moments: e.target.checked
                      ? [...settings.moments, m]
                      : settings.moments.filter((x) => x !== m),
                  })
                }
              />
            ))}
          </fieldset>
          <label className="flex flex-wrap items-center gap-2 text-[13px] text-text">
            <span className="font-medium">When</span>
            <select
              value={settings.delayMinutes}
              disabled={!canManage || saving}
              data-testid="review-ask-delay"
              onChange={(e) => void save({ ...settings, delayMinutes: Number(e.target.value) })}
              className="h-8 rounded-control border border-border bg-card px-2 text-[13px]"
            >
              {delays.map((d) => (
                <option key={d.minutes} value={d.minutes}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          {afterJob && settings.delayMinutes < REVIEW_ASK_AFTER_THANK_YOU_MINUTES ? (
            <p className="text-[12.5px] text-text-3">
              After a job, if{' '}
              <Link href={thankYouHref} className="font-medium text-accent-text">
                Thank-you after the job
              </Link>{' '}
              is on, this waits until the next day, so they don’t get two messages in a row.
            </p>
          ) : null}
          <Checkbox
            label={`Remind them once, ${REVIEW_ASK_REMINDER_DAYS} days later, if they haven’t opened it`}
            checked={settings.reminder}
            disabled={!canManage || saving}
            data-testid="review-ask-reminder"
            onChange={(e) => void save({ ...settings, reminder: e.target.checked })}
          />
        </div>
      ) : null}

      {sent > 0 || asks.recent.length > 0 ? (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-[13px] text-text-2" data-testid="review-ask-last30">
            Last 30 days: {sent} sent, {opened} opened, {reviewed} left a review or went to Google.
          </p>
          <ul className="divide-y divide-border">
            {asks.recent.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-[13px]"
                data-testid="review-ask-row"
              >
                <span className="min-w-0">
                  <Link
                    href={`/app/w/${workspaceId}/customers/people/${a.personId}`}
                    className="font-medium text-text hover:underline"
                  >
                    {a.personName}
                  </Link>
                  <span className="text-text-3"> · {REVIEW_ASK_SOURCE_WORDS[a.moment]}</span>
                </span>
                <span className="text-text-2">{reviewAskStatusWords(a, zone)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
