'use client';
import { Monitor } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api/client';
import {
  POPUP_WORDS as W,
  popupState,
  turnOffPopups,
  turnOnPopups,
  type PopupState,
} from '@/lib/computer-popups';

/**
 * Settings → Account → Notifications: pop-ups on this computer (20261027038100), beside the phones badge. Off, a
 * button turns them on (the browser asks first); on, a badge says so with Turn off beside it. A browser that can't
 * show them, or has them blocked, says what to do instead. What pops up follows the Push switches below.
 */
export function ComputerPopups({ userId }: { userId: string }) {
  const [state, setState] = useState<PopupState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void popupState(userId).then((s) => {
      if (live) setState(s);
    });
    return () => {
      live = false;
    };
  }, [userId]);

  async function on() {
    setBusy(true);
    try {
      const ended = await turnOnPopups(userId);
      setState(ended);
      if (ended === 'on') toast.success(W.turnedOn);
      else if (ended === 'blocked') toast.error(W.denied);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function off() {
    setBusy(true);
    try {
      await turnOffPopups('turned_off');
      setState('off');
      toast.success(W.turnedOff);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (state === null) return null;
  if (state === 'unsupported')
    return (
      <Badge
        variant="gray"
        className="h-6 px-2.5 text-[12.5px] font-semibold"
        title={W.unsupportedWhy}
        data-testid="computer-popups"
        data-state={state}
      >
        <Monitor className="h-[13px] w-[13px]" strokeWidth={1.75} />
        {W.unsupported}
      </Badge>
    );
  if (state === 'blocked')
    return (
      <p
        className="max-w-[320px] text-[12.5px] leading-[1.4] text-text-3"
        data-testid="computer-popups"
        data-state={state}
      >
        {W.blocked}
      </p>
    );
  if (state === 'on')
    return (
      <span className="flex items-center gap-1.5" data-testid="computer-popups" data-state={state}>
        <Badge variant="accent" className="h-6 px-2.5 text-[12.5px] font-semibold">
          <Monitor className="h-[13px] w-[13px]" strokeWidth={1.75} />
          {W.on}
        </Badge>
        <Button
          variant="ghost"
          size="sm"
          loading={busy}
          onClick={() => void off()}
          data-testid="computer-popups-off"
        >
          {W.turnOff}
        </Button>
      </span>
    );
  return (
    <Button
      variant="secondary"
      size="sm"
      loading={busy}
      onClick={() => void on()}
      data-testid="computer-popups"
      data-state={state}
    >
      <Monitor className="h-[14px] w-[14px]" strokeWidth={1.75} />
      {W.turnOn}
    </Button>
  );
}
