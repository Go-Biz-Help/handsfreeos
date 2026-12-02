'use client';
import { pickedSendTime, SEND_LATER_WORDS, sendLaterChoices, sendLaterStart } from '@hfos/core';
import { CalendarClock, ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/**
 * Send later, beside an email's Send button (a customer, 1 Dec 2026: "a delay where you tell it what time to send the
 * email"): tomorrow morning or afternoon, Monday morning, or a date and time picked, all where the business is.
 */
export function SendLaterMenu({
  timeZone,
  disabled,
  onPick,
  className,
}: {
  timeZone: string;
  disabled?: boolean;
  onPick: (at: Date) => void;
  className?: string;
}) {
  const [picking, setPicking] = useState(false);
  // Worked out when the menu opens, so "Tomorrow" is tomorrow even on a box left open overnight.
  const [now, setNow] = useState(() => new Date());
  const choices = sendLaterChoices(timeZone, now);
  return (
    <>
      <DropdownMenu onOpenChange={(open) => open && setNow(new Date())}>
        <DropdownMenuTrigger
          disabled={disabled}
          aria-label={SEND_LATER_WORDS.menu}
          title={SEND_LATER_WORDS.title}
          data-testid="composer-send-later"
          className={cn(
            'inline-flex h-8 w-7 items-center justify-center rounded-r-control border-l border-white/25 bg-accent text-white outline-none transition-colors hover:bg-accent-hover focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
        >
          <ChevronDown className="h-4 w-4" strokeWidth={1.75} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[240px]">
          <DropdownMenuLabel>{SEND_LATER_WORDS.title}</DropdownMenuLabel>
          {choices.map((c) => (
            <DropdownMenuItem
              key={c.key}
              onSelect={() => onPick(c.at)}
              data-testid={`send-later-${c.key}`}
            >
              <span className="flex-1">{c.label}</span>
              <span className="text-xs text-text-3">{c.when}</span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setPicking(true)} data-testid="send-later-pick">
            <CalendarClock className="h-4 w-4 text-text-3" strokeWidth={1.5} />
            {SEND_LATER_WORDS.pick}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={picking} onOpenChange={setPicking}>
        {picking ? (
          <PickTime
            timeZone={timeZone}
            onPick={(at) => {
              setPicking(false);
              onPick(at);
            }}
          />
        ) : null}
      </Dialog>
    </>
  );
}

function PickTime({ timeZone, onPick }: { timeZone: string; onPick: (at: Date) => void }) {
  const [start] = useState(() => sendLaterStart(timeZone));
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [error, setError] = useState<string | null>(null);
  const dateId = useId();
  const timeId = useId();
  function schedule() {
    const got = pickedSendTime(date, time, timeZone);
    if (!got.ok) setError(got.error);
    else onPick(got.at);
  }
  return (
    <DialogContent title={SEND_LATER_WORDS.title} description={SEND_LATER_WORDS.zone(timeZone)}>
      <form
        className="mt-4 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          schedule();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label={SEND_LATER_WORDS.date} htmlFor={dateId}>
            <Input
              id={dateId}
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setError(null);
              }}
              data-testid="send-later-date"
            />
          </Field>
          <Field label={SEND_LATER_WORDS.time} htmlFor={timeId}>
            <Input
              id={timeId}
              type="time"
              value={time}
              onChange={(e) => {
                setTime(e.target.value);
                setError(null);
              }}
              data-testid="send-later-time"
            />
          </Field>
        </div>
        {error ? (
          <p role="alert" className="text-[13px] text-danger-text" data-testid="send-later-error">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button type="submit" data-testid="send-later-schedule">
            {SEND_LATER_WORDS.schedule}
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}
