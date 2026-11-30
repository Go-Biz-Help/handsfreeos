'use client';
import { CALL_RINGS_WORDS, firstNameOf, formatPhone, type CallRings } from '@hfos/core';
import { Monitor, PhoneCall, PhoneOff, Smartphone } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ComponentType, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Callout } from '@/components/crm/chips';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { useCalls } from '@/lib/calls/call-provider';

const W = CALL_RINGS_WORDS;
const S = W.standIn;

/** Whose box this is and what's in it (call_rings.get). */
export interface CallRingsBox {
  person: { userId: string; name: string; yours: boolean };
  rings: CallRings;
  cell: { e164: string; verifiedAt: string | null } | null;
}

/**
 * Where calls ring for you (30 Nov 2026): when a customer calls the business, whether HandsFreeOS on a computer rings
 * for this person, the HandsFreeOS app (like a normal call, app 1.0.1 and later), their own confirmed cell, or any
 * mix. Just theirs, for this business; it saves as it's flipped (call_rings.set). The app row names the phones that
 * can ring (`phones`), or says how to get one ready. The cell comes from My cell phone (`cellHref`), where it's added
 * and confirmed with one call. On Account for everyone, and at the top of Settings → Texting & calls for whoever
 * manages the number.
 *
 * The founder working in a customer's business as its owner sees that business owner's picks and changes them for
 * them (the owner, 30 Nov 2026: "i should be seeing what the user sees"). The cell is the owner's to add and confirm,
 * and this browser's calls and the phones signed in here are the founder's, so none of those show then.
 */
export function CallRingsSection({
  workspaceId,
  businessName,
  box,
  cellHref,
  phones = null,
}: {
  workspaceId: string;
  businessName: string;
  box: CallRingsBox;
  /** Where My cell phone is, to add, confirm or change the cell. */
  cellHref: string;
  /** The phones they're signed in on that can ring (core's ringingPhoneNames), or null when they couldn't be read. */
  phones?: readonly string[] | null;
}) {
  const router = useRouter();
  const calls = useCalls();
  const { cell } = box;
  const yours = box.person.yours;
  const first = firstNameOf(box.person.name);
  const [rings, setRings] = useState<CallRings>(box.rings);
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
      // This browser's calls follow its own person's pick, never the business owner's the founder changed.
      if (part === 'computer' && yours) calls.noteRingsHere(out.rings.computer);
      toast.success(
        part === 'computer'
          ? on
            ? yours
              ? W.saved.computerOn
              : S.saved.computerOn(first)
            : yours
              ? W.saved.computerOff
              : S.saved.computerOff(first)
          : part === 'app'
            ? on
              ? yours
                ? W.saved.appOn
                : S.saved.appOn(first)
              : yours
                ? W.saved.appOff
                : S.saved.appOff(first)
            : on && confirmed
              ? W.saved.cellOn(confirmed.e164)
              : yours
                ? W.saved.cellOff
                : S.saved.cellOff(first),
      );
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const here = !yours ? null : calls.readiness === 'ready' ? (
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
      <Badge
        variant="accent"
        className="h-[22px] text-xs font-semibold"
        data-testid="call-rings-whose"
      >
        {yours ? W.justYou : S.badge(first)}
      </Badge>
      <h2 className="mt-2 text-lg font-semibold tracking-tight">{W.title}</h2>
      <p className="mt-1 text-[13px] text-text-2">
        {yours ? W.intro(businessName) : S.intro(businessName, first)}
      </p>

      <div className="mt-3 flex flex-col">
        <Row
          icon={Monitor}
          title={W.computer.title}
          hint={yours ? W.computer.hint : S.computerHint(first)}
          extra={rings.computer ? here : null}
          control={
            <Switch
              checked={rings.computer}
              onChange={(on) => void flip('computer', on)}
              label={yours ? W.computer.switchLabel : S.computerSwitch(first)}
              busy={busy === 'computer'}
              testId="call-rings-computer"
            />
          }
        />
        <Row
          icon={PhoneCall}
          title={W.app.title}
          hint={yours ? W.app.hint : S.appHint(first)}
          extra={
            yours && rings.app && phones ? (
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
              label={yours ? W.app.switchLabel : S.appSwitch(first)}
              busy={busy === 'app'}
              testId="call-rings-app"
            />
          }
        />
        <Row
          icon={Smartphone}
          title={
            <>
              {yours ? W.cell.title : S.cellTitle(first)}
              {cell ? (
                <span className="ml-2 font-mono text-[13.5px] font-medium text-text-2">
                  {formatPhone(cell.e164)}
                </span>
              ) : null}
            </>
          }
          hint={
            yours
              ? confirmed
                ? W.cell.hint
                : cell
                  ? W.cell.confirmHint(cell.e164)
                  : W.cell.addHint
              : confirmed
                ? S.cellHint(first)
                : cell
                  ? S.confirmHint(first, cell.e164)
                  : S.addHint(first)
          }
          extra={
            yours ? (
              <a
                href={cellHref}
                className="text-[13px] font-medium text-accent-text hover:underline"
              >
                {confirmed ? W.cell.change : cell ? W.cell.confirm : W.cell.add}
              </a>
            ) : null
          }
          control={
            <Switch
              checked={rings.cell}
              onChange={(on) => void flip('cell', on)}
              label={yours ? W.cell.switchLabel : S.cellSwitch(first)}
              busy={busy === 'cell'}
              disabled={!confirmed && !rings.cell}
              testId="call-rings-cell"
            />
          }
        />
      </div>

      {!rings.computer && !rings.app && !rings.cell ? (
        <Callout tone="warning" icon={PhoneOff} className="mt-3" data-testid="call-rings-nothing">
          {yours ? W.nothing : S.nothing(first)}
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
