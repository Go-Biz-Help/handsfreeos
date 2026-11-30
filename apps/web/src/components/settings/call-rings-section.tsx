'use client';
import { CALL_RINGS_WORDS, formatPhone, type CallRings } from '@hfos/core';
import { Monitor, PhoneCall, PhoneOff, Smartphone } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ComponentType, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Callout } from '@/components/crm/chips';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { CellPhone } from '@/lib/api/types';
import { useCalls } from '@/lib/calls/call-provider';

const W = CALL_RINGS_WORDS;

/**
 * Where calls ring for you (30 Nov 2026): when a customer calls the business, whether HandsFreeOS on a computer rings
 * for this person, the HandsFreeOS app (like a normal call, app 1.0.1 and later), their own confirmed cell, or any
 * mix. Just theirs, for this business; it saves as it's flipped (call_rings.set). The app row names the phones that
 * can ring (`phones`), or says how to get one ready. The cell comes from My cell phone (`cellHref`), where it's added
 * and confirmed with one call. On Account for everyone, and at the top of Settings → Texting & calls for whoever
 * manages the number.
 */
export function CallRingsSection({
  workspaceId,
  businessName,
  initial,
  cell,
  cellHref,
  phones = null,
}: {
  workspaceId: string;
  businessName: string;
  initial: CallRings;
  /** Their own cell (user_phone.get), or null when they haven't added one. */
  cell: CellPhone | null;
  /** Where My cell phone is, to add, confirm or change the cell. */
  cellHref: string;
  /** The phones they're signed in on that can ring (core's ringingPhoneNames), or null when they couldn't be read. */
  phones?: readonly string[] | null;
}) {
  const router = useRouter();
  const calls = useCalls();
  const [rings, setRings] = useState<CallRings>(initial);
  const [busy, setBusy] = useState<keyof CallRings | null>(null);
  const confirmed = cell?.verifiedAt ? cell : null;

  async function flip(part: keyof CallRings, on: boolean) {
    setBusy(part);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/call_rings.set', {
          body: { workspaceId, [part]: on },
        }),
      );
      setRings(out.rings);
      if (part === 'computer') calls.noteRingsHere(out.rings.computer);
      toast.success(
        part === 'computer'
          ? on
            ? W.saved.computerOn
            : W.saved.computerOff
          : part === 'app'
            ? on
              ? W.saved.appOn
              : W.saved.appOff
            : on && confirmed
              ? W.saved.cellOn(confirmed.e164)
              : W.saved.cellOff,
      );
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const here =
    calls.readiness === 'ready' ? (
      <Badge variant="ok" className="h-6 px-2.5 text-[12.5px] font-semibold">
        <span aria-hidden className="h-2 w-2 rounded-full bg-success" />
        {W.computer.ready}
      </Badge>
    ) : calls.readiness === 'off' || calls.readiness === 'starting' ? (
      <Button
        size="sm"
        variant="secondary"
        loading={calls.readiness === 'starting'}
        onClick={() => void calls.enable()}
        data-testid="call-rings-turn-on"
      >
        {W.computer.turnOn}
      </Button>
    ) : null;

  return (
    <div data-testid="call-rings">
      <Badge variant="accent" className="h-[22px] text-xs font-semibold">
        {W.justYou}
      </Badge>
      <h2 className="mt-2 text-lg font-semibold tracking-tight">{W.title}</h2>
      <p className="mt-1 text-[13px] text-text-2">{W.intro(businessName)}</p>

      <div className="mt-3 flex flex-col">
        <Row
          icon={Monitor}
          title={W.computer.title}
          hint={W.computer.hint}
          extra={rings.computer ? here : null}
          control={
            <Switch
              checked={rings.computer}
              onChange={(on) => void flip('computer', on)}
              label={W.computer.switchLabel}
              busy={busy === 'computer'}
              testId="call-rings-computer"
            />
          }
        />
        <Row
          icon={PhoneCall}
          title={W.app.title}
          hint={W.app.hint}
          extra={
            rings.app && phones ? (
              phones.length ? (
                <Badge
                  variant="ok"
                  className="h-6 px-2.5 text-[12.5px] font-semibold"
                  data-testid="call-rings-app-phones"
                >
                  <span aria-hidden className="h-2 w-2 rounded-full bg-success" />
                  {W.app.onPhones(phones)}
                </Badge>
              ) : (
                <span className="text-[13px] text-warning-text" data-testid="call-rings-app-phones">
                  {W.app.noPhone}
                </span>
              )
            ) : null
          }
          control={
            <Switch
              checked={rings.app}
              onChange={(on) => void flip('app', on)}
              label={W.app.switchLabel}
              busy={busy === 'app'}
              testId="call-rings-app"
            />
          }
        />
        <Row
          icon={Smartphone}
          title={
            <>
              {W.cell.title}
              {cell ? (
                <span className="ml-2 font-mono text-[13.5px] font-medium text-text-2">
                  {formatPhone(cell.e164)}
                </span>
              ) : null}
            </>
          }
          hint={confirmed ? W.cell.hint : cell ? W.cell.confirmHint(cell.e164) : W.cell.addHint}
          extra={
            <a href={cellHref} className="text-[13px] font-medium text-accent-text hover:underline">
              {confirmed ? W.cell.change : cell ? W.cell.confirm : W.cell.add}
            </a>
          }
          control={
            <Switch
              checked={rings.cell}
              onChange={(on) => void flip('cell', on)}
              label={W.cell.switchLabel}
              busy={busy === 'cell'}
              disabled={!confirmed && !rings.cell}
              testId="call-rings-cell"
            />
          }
        />
      </div>

      {!rings.computer && !rings.app && !rings.cell ? (
        <Callout tone="warning" icon={PhoneOff} className="mt-3" data-testid="call-rings-nothing">
          {W.nothing}
        </Callout>
      ) : null}
      <p className="mt-3 border-t border-border pt-3 text-[13px] text-text-2">{W.footer}</p>
    </div>
  );
}

function Row({
  icon: Icon,
  title,
  hint,
  extra,
  control,
}: {
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  title: ReactNode;
  hint: string;
  extra?: ReactNode;
  control: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3.5 border-t border-border py-3.5">
      <span className="flex h-9 w-9 flex-none items-center justify-center rounded-[9px] bg-accent-soft text-accent-text">
        <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[14.5px] font-semibold">{title}</span>
        <span className="text-[13px] text-text-2">{hint}</span>
        {extra ? <span className="mt-1.5 flex flex-wrap items-center gap-2">{extra}</span> : null}
      </span>
      <span className="pt-1">{control}</span>
    </div>
  );
}
