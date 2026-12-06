import { fmtMonthYear, fmtWeekRangeShort, zoneLabel } from '@hfos/core';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { ChevronLeft, ChevronRight } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Segmented } from '@/components/ui/segmented';
import { Text } from '@/components/ui/text';

import { DayStrip } from './day-strip';

/**
 * The views a phone gets. Team and Resources are a column per person or per truck, which wants a screen wider than
 * this one, so the phone offers the three that are about one stretch of time — the same three the web shows at 390 px.
 */
export type CalendarView = 'day' | 'week' | 'month';

export const VIEWS = [
  { value: 'day', label: 'Day', testID: 'calendar-view-day' },
  { value: 'week', label: 'Week', testID: 'calendar-view-week' },
  { value: 'month', label: 'Month', testID: 'calendar-view-month' },
] as const;

/**
 * Everything over the list: the month (or the week's dates) with an arrow either side, the business's zone, the
 * week's strip on the day view, then Today with Day, Week and Month, and Everyone or Just me.
 *
 * The strip stays second, right under the title, wherever the rest goes: it is what a thumb reaches for.
 */
export function CalendarHeader({
  view,
  date,
  today,
  days,
  marked,
  timeZone,
  mine,
  onView,
  onStep,
  onToday,
  onDate,
  onMine,
  wide = false,
  controlsInBar = false,
}: {
  view: CalendarView;
  date: string;
  today: string;
  /** The week behind the strip; the month view has its own grid under this. */
  days: readonly string[];
  marked: ReadonlySet<string>;
  timeZone: string;
  mine: boolean;
  onView: (view: CalendarView) => void;
  /** A week at a time, or a month of them on the month view. */
  onStep: (delta: number) => void;
  onToday: () => void;
  onDate: (date: string) => void;
  onMine: (mine: boolean) => void;
  /**
   * A screen wide enough for one row (the iPhone Duo's inner screen): the title, Today, the views and whose day side
   * by side, wrapping onto a second row where they don't fit, so the week grid under it gets the height.
   */
  wide?: boolean;
  /** On the iPhone Duo, Today and the View menu are buttons in the column down the edge, not rows here. */
  controlsInBar?: boolean;
}) {
  const stepWord = view === 'month' ? 'month' : 'week';
  const title =
    view === 'week' && days.length
      ? fmtWeekRangeShort(days[0]!, days[days.length - 1]!)
      : fmtMonthYear(date);
  const titleRow = (
    <View className="min-w-0 flex-row items-center gap-0.5">
      <Step label={`Previous ${stepWord}`} testID="calendar-prev" onPress={() => onStep(-1)}>
        <Icon as={ChevronLeft} className="size-[18px] text-text-2" />
      </Step>
      <Text className="text-[15px] font-semibold" numberOfLines={1} testID="calendar-title">
        {title}
      </Text>
      <Step label={`Next ${stepWord}`} testID="calendar-next" onPress={() => onStep(1)}>
        <Icon as={ChevronRight} className="size-[18px] text-text-2" />
      </Step>
    </View>
  );
  const zone = (
    <Text className="text-xs text-text-3" testID="calendar-zone">
      {zoneLabel(timeZone)}
    </Text>
  );
  // The month is its own strip, and the week list names every day, so only the day view needs one.
  const strip =
    view === 'day' ? (
      <DayStrip days={days} date={date} today={today} marked={marked} onDate={onDate} />
    ) : null;
  const todayButton = (
    <Button variant="secondary" size="sm" onPress={onToday} testID="calendar-today">
      Today
    </Button>
  );
  const views = (className: string) => (
    <Segmented<CalendarView>
      label="View"
      className={className}
      value={view}
      onChange={onView}
      options={VIEWS}
    />
  );
  const whose = (className?: string) => (
    <Segmented<'all' | 'mine'>
      label="Whose day"
      className={className}
      value={mine ? 'mine' : 'all'}
      onChange={(v) => onMine(v === 'mine')}
      options={[
        { value: 'all', label: 'Everyone', testID: 'calendar-everyone' },
        { value: 'mine', label: 'Just me', testID: 'calendar-just-me' },
      ]}
    />
  );

  if (controlsInBar)
    return (
      <View className="gap-2 border-b border-border bg-card px-3 pb-2.5 pt-2.5">
        <View className="flex-row items-center justify-between gap-2 px-1">
          {titleRow}
          {zone}
        </View>
        {strip}
      </View>
    );
  if (wide)
    return (
      <View className="gap-2 border-b border-border bg-card px-3 pb-2.5 pt-2.5">
        <View className="flex-row flex-wrap items-center gap-x-3 gap-y-2">
          {titleRow}
          {zone}
          <View className="flex-1" />
          {todayButton}
          {views('w-[210px]')}
          {whose('w-[190px]')}
        </View>
        {strip}
      </View>
    );
  return (
    <View className="gap-2 border-b border-border bg-card px-3 pb-3 pt-2.5">
      <View className="flex-row items-center justify-between gap-2 px-1">
        {titleRow}
        {zone}
      </View>

      {strip}

      <View className="flex-row items-center gap-2">
        {todayButton}
        {views('flex-1')}
      </View>

      {whose()}
    </View>
  );
}

/** An arrow beside the title, with the 44 px of touch a thumb needs around its 32. */
function Step({
  label,
  testID,
  onPress,
  children,
}: {
  label: string;
  testID: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      role="button"
      accessibilityLabel={label}
      testID={testID}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      className="size-8 items-center justify-center rounded-control active:bg-card-2"
    >
      {children}
    </Pressable>
  );
}
