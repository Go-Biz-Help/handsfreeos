import {
  agendaEmptyWords,
  appointmentCount,
  dayHeadingShort,
  localDateOf,
  TASK_WORDS,
  type TaskOut,
} from '@hfos/core';
import { router, type Href } from 'expo-router';
import * as React from 'react';
import { ScrollView, View } from 'react-native';

import {
  useAgendaDay,
  useCalendarRange,
  useCalendarZone,
  useNow,
  type PhoneAppointment,
} from '@/calendar/use-calendar';
import { AgendaRow, BusyRow, NowRow, TimeZoneProvider } from '@/components/calendar/agenda-row';
import { businessHref, useBusiness } from '@/components/shell/business-context';
import { TaskRow } from '@/components/tasks/task-row';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { buzz } from '@/lib/haptics';
import { completeTask, reopenTask } from '@/tasks/actions';
import { taskRecordPath } from '@/tasks/record-path';
import { useTasks } from '@/tasks/use-tasks';

/** The tasks Today shows: the person's own that are late or due today, as the Tasks page groups them. */
const DUE = new Set(['overdue', 'today']);

/**
 * Today, beside Home's list on the iPhone Duo's inner screen (src/lib/duo.ts, the design board's "Home, open
 * sideways"): the day's appointments as the Calendar lists them, then the person's own tasks that are late or due
 * today. Each opens what it opens on its own tab, and a task's circle completes it there too.
 */
export function TodayPane() {
  const { business, me } = useBusiness();
  const timeZone = useCalendarZone();
  const now = useNow();
  const today = localDateOf(now, timeZone);
  const days = React.useMemo(() => [today], [today]);
  const range = useCalendarRange(days, timeZone);
  const day = useAgendaDay(range, today, today, timeZone, false, now);
  const tasks = useTasks('mine');
  const due = tasks.groups.filter((g) => DUE.has(g.key)).flatMap((g) => g.items);
  const empty = agendaEmptyWords(false);

  const openAppointment = (a: PhoneAppointment) =>
    router.push(businessHref(business.id, `calendar/${a.id}`) as Href);
  const openTask = (task: TaskOut) => {
    const path = taskRecordPath(task);
    if (path) router.push(businessHref(business.id, path) as Href);
  };
  const toggle = async (task: TaskOut) => {
    if (task.doneAt) await reopenTask(business.id, task.id);
    else {
      await completeTask(business.id, task.id, me.user.id);
      buzz('done');
      toast.show(TASK_WORDS.completed);
    }
  };

  return (
    <TimeZoneProvider value={timeZone}>
      <ScrollView contentContainerClassName="gap-3 p-3 pb-8" testID="home-today">
        <View className="flex-row items-center justify-between px-1">
          <Text variant="group">{dayHeadingShort(today, today, false)}</Text>
          <Text className="text-xs text-text-3">{appointmentCount(day.onDay.length)}</Text>
        </View>
        {day.onDay.length === 0 ? (
          <Card className="px-4 py-6" testID="home-today-none">
            <Text className="text-center text-[15px] font-semibold">{empty.title}</Text>
            <Text className="mt-1 text-center text-[13px] text-text-2">{empty.body}</Text>
          </Card>
        ) : (
          <Card className="overflow-hidden" testID="home-today-agenda">
            {day.rows.map((row, i) =>
              row.kind === 'now' ? (
                <NowRow key={`now-${i}`} at={row.at} />
              ) : row.kind === 'busy' ? (
                <BusyRow key={`busy-${i}`} busy={row.busy} end={row.end} />
              ) : (
                <AgendaRow
                  key={row.appt.id}
                  appt={row.appt as PhoneAppointment}
                  now={now}
                  onPress={openAppointment}
                />
              ),
            )}
          </Card>
        )}
        <Text variant="group" className="mt-2 px-1">
          {`${TASK_WORDS.title} · ${due.length}`}
        </Text>
        {due.length === 0 ? (
          <Card className="px-4 py-6" testID="home-today-no-tasks">
            <Text className="text-center text-[13px] text-text-2">
              {TASK_WORDS.nothingOnYourList}
            </Text>
          </Card>
        ) : (
          <Card className="overflow-hidden pr-3" testID="home-today-tasks">
            {due.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                showRelated
                onToggle={(t) => void toggle(t)}
                onPress={openTask}
                timeZone={tasks.timeZone}
              />
            ))}
          </Card>
        )}
      </ScrollView>
    </TimeZoneProvider>
  );
}
