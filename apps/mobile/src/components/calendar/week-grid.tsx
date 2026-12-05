import {
  appointmentCount,
  BUSY_TITLE,
  dayHeadingShort,
  fmtTime,
  hourLabel,
  isNotBookedYet,
  isPast,
  NOTHING_BOOKED,
  nowLabel,
  overlapLanes,
  placeOnDay,
  rowTimeOf,
  visibleHours,
  wallMinutes,
  weekdayShort,
  type BusyBlock,
  type LanePlacement,
  type MinuteSpan,
} from '@hfos/core';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import type { PhoneAppointment, WeekGridDay } from '@/calendar/use-calendar';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

import { apptLabel, useTimeZone } from './agenda-row';

/** Points per hour, as the design board draws the inner screen's week. */
const HOUR = 54;
const PX = HOUR / 60;
/** The hours down the left. */
const GUTTER = 44;

/** The calendar's colour behind its block, faint enough for the words on it to read in either theme. */
const tint = (color: string): string | undefined =>
  /^#[0-9a-f]{6}$/i.test(color) ? `${color}33` : undefined;

/**
 * **The week as seven columns of time**, for a screen wide enough to hold them side by side: the iPhone Duo's inner
 * screen, held either way (the design board's "Calendar, open sideways"). The web's week grid, read from the phone's
 * own copy: hours down the left, each appointment a block from its start to its end in its calendar's colour,
 * overlapping ones side by side (core's `overlapLanes`, as the web places them), and the red line at the current time
 * on today.
 *
 * The hours run 7 AM to 7 PM, widened to take in anything earlier or later. A day's heading opens that day on its own,
 * as the list's headings do, and a block opens its appointment.
 *
 * Narrower screens keep the week as one list (useAgendaWeek): seven columns of 50 points can't say what anything is.
 */
export function WeekGrid({
  days,
  now,
  onOpen,
  onDay,
}: {
  days: readonly WeekGridDay[];
  now: number;
  onOpen: (appt: PhoneAppointment) => void;
  onDay: (date: string) => void;
}) {
  const timeZone = useTimeZone();
  const placed = React.useMemo(
    () =>
      days.map((day) => {
        const spans = new Map<string, MinuteSpan>();
        for (const a of day.appointments) {
          const span = placeOnDay(Date.parse(a.startsAt), Date.parse(a.endsAt), day.date, timeZone);
          if (span) spans.set(a.id, span);
        }
        const lanes = overlapLanes(
          day.appointments
            .filter((a) => spans.has(a.id))
            .map((a) => ({ id: a.id, start: Date.parse(a.startsAt), end: Date.parse(a.endsAt) })),
        );
        const busy: { block: BusyBlock; span: MinuteSpan }[] = [];
        for (const block of day.busy) {
          const span = placeOnDay(
            Date.parse(block.startsAt),
            Date.parse(block.endsAt),
            day.date,
            timeZone,
          );
          if (span) busy.push({ block, span });
        }
        return { day, spans, lanes, busy };
      }),
    [days, timeZone],
  );
  const hours = React.useMemo(
    () => visibleHours(placed.flatMap((p) => [...p.spans.values(), ...p.busy.map((b) => b.span)])),
    [placed],
  );
  const first = hours.from * 60;
  const last = hours.to * 60;
  const lines = Array.from({ length: hours.to - hours.from - 1 }, (_, i) => hours.from + i + 1);
  const today = days.find((d) => d.today)?.date ?? '';
  const nowMinutes = wallMinutes(now, timeZone);
  /** Where a minute of the day sits down the grid. */
  const y = (minutes: number) => (Math.min(Math.max(minutes, first), last) - first) * PX;

  return (
    <View className="flex-1" testID="calendar-week-grid">
      <View className="flex-row border-b border-border pb-1.5 pt-1" style={{ paddingLeft: GUTTER }}>
        {days.map((d) => {
          const words = appointmentCount(d.appointments.length) || NOTHING_BOOKED;
          return (
            <Pressable
              key={d.date}
              role="button"
              accessibilityLabel={`${dayHeadingShort(d.date, today, false)} · ${words}`}
              testID={`week-grid-day-${d.date}`}
              onPress={() => onDay(d.date)}
              className="min-h-11 flex-1 items-center justify-center active:opacity-70"
            >
              <View
                className={cn(
                  'flex-row items-baseline gap-1 rounded-control px-2 py-0.5',
                  d.today && 'bg-accent',
                )}
              >
                <Text className={cn('text-[13px]', d.today ? 'text-white/85' : 'text-text-2')}>
                  {weekdayShort(d.date)}
                </Text>
                <Text
                  className={cn('text-base font-semibold', d.today ? 'text-white' : 'text-text')}
                >
                  {Number(d.date.slice(8))}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <ScrollView contentContainerClassName="pb-6" testID="week-grid-hours">
        <View className="flex-row" style={{ height: (hours.to - hours.from) * HOUR }}>
          <View
            style={{ width: GUTTER }}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {lines.map((h) => (
              <Text
                key={h}
                className="absolute right-1.5 text-[11px] text-text-3"
                style={{ top: y(h * 60) - 7 }}
              >
                {hourLabel(h)}
              </Text>
            ))}
          </View>
          {placed.map(({ day, spans, lanes, busy }) => (
            <View
              key={day.date}
              className={cn('flex-1 border-l border-border', day.today && 'bg-card')}
              testID={`week-grid-column-${day.date}`}
            >
              {lines.map((h) => (
                <View
                  key={h}
                  pointerEvents="none"
                  className="absolute left-0 right-0 border-t border-border"
                  style={{ top: y(h * 60) }}
                />
              ))}
              <View className="absolute bottom-0 left-[3px] right-[3px] top-0">
                {busy.map(({ block, span }) => (
                  <View
                    key={block.startsAt}
                    accessible
                    accessibilityLabel={`${BUSY_TITLE} · ${fmtTime(block.startsAt, timeZone)}`}
                    className="absolute left-0 right-0 overflow-hidden rounded-md border-l-[3px] border-border-strong bg-card-2 px-1.5 py-1"
                    style={{
                      top: y(span.top),
                      height: Math.max(18, y(span.bottom) - y(span.top) - 2),
                    }}
                  >
                    <Text className="text-xs font-semibold text-text-2" numberOfLines={1}>
                      {BUSY_TITLE}
                    </Text>
                  </View>
                ))}
                {day.appointments.map((a) => {
                  const span = spans.get(a.id);
                  if (!span) return null;
                  return (
                    <Block
                      key={a.id}
                      appt={a}
                      top={y(span.top)}
                      height={Math.max(18, y(span.bottom) - y(span.top) - 2)}
                      lane={lanes.get(a.id) ?? { lane: 0, lanes: 1 }}
                      now={now}
                      onOpen={onOpen}
                    />
                  );
                })}
              </View>
              {day.today && nowMinutes >= first && nowMinutes <= last ? (
                <View
                  pointerEvents="none"
                  accessibilityLabel={nowLabel(now, timeZone)}
                  testID="week-grid-now"
                  className="absolute left-0 right-0 h-0.5 bg-danger"
                  style={{ top: y(nowMinutes) }}
                >
                  <View className="absolute -left-1 -top-1 size-2.5 rounded-full bg-danger" />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

/**
 * One appointment on the grid: what it is, then when and who for when there is room. A time nobody has been promised
 * yet wears amber, as on the list, and one that's over or cancelled is faded.
 */
function Block({
  appt,
  top,
  height,
  lane,
  now,
  onOpen,
}: {
  appt: PhoneAppointment;
  top: number;
  height: number;
  lane: LanePlacement;
  now: number;
  onOpen: (appt: PhoneAppointment) => void;
}) {
  const timeZone = useTimeZone();
  const unbooked = isNotBookedYet(appt, now);
  const faded = isPast(appt, now) || appt.status !== 'scheduled';
  const line = [rowTimeOf(appt, timeZone).at, appt.customers[0]?.name].filter(Boolean).join(' · ');
  return (
    <Pressable
      role="button"
      accessibilityLabel={apptLabel(appt, now, timeZone)}
      testID={`week-grid-appt-${appt.id}`}
      onPress={() => onOpen(appt)}
      className={cn(
        'absolute overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 active:opacity-70',
        unbooked ? 'border-warning-text bg-warning-soft' : 'bg-card-2',
        faded && 'opacity-60',
      )}
      style={{
        top,
        height,
        left: `${(lane.lane / lane.lanes) * 100}%`,
        width: `${100 / lane.lanes}%`,
        ...(unbooked ? null : { borderLeftColor: appt.calendarColor }),
        ...(!unbooked && tint(appt.calendarColor)
          ? { backgroundColor: tint(appt.calendarColor) }
          : null),
      }}
    >
      <Text className="text-xs font-semibold leading-4" numberOfLines={1}>
        {appt.title}
      </Text>
      {height >= 34 ? (
        <Text className="text-[11.5px] leading-4 text-text-2" numberOfLines={1}>
          {line}
        </Text>
      ) : null}
    </Pressable>
  );
}
