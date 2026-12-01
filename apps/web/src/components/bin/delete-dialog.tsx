'use client';
import {
  BIN_WORDS,
  binContentsTotal,
  binDeleteBox,
  binDeletedWords,
  binRestoredWords,
  UNDO_WORDS,
  type BinKind,
} from '@hfos/core';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Callout } from '@/components/crm/chips';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { BinPreviewItem } from '@/lib/api/types';

/** The most the API takes at once: a page of a list. A longer selection goes a page at a time. */
const AT_ONCE = 100;
const pages = <T,>(list: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(list.length / AT_ONCE) }, (_, i) =>
    list.slice(i * AT_ONCE, (i + 1) * AT_ONCE),
  );

async function preview(workspaceId: string, kind: BinKind, ids: readonly string[]) {
  const found: BinPreviewItem[] = [];
  for (const part of pages(ids))
    found.push(
      ...unwrap(
        await apiBrowser().POST('/v1/queries/bin.preview', {
          body: { workspaceId, kind, ids: part },
        }),
      ).items,
    );
  return found;
}

/** What deleting answers for each one: where it waits in the bin, so Undo can bring it back. */
interface Binned {
  readonly binItemId: string;
}
const binnedOf = (out: unknown): Binned[] =>
  (out as { deleted?: Binned[] } | null)?.deleted?.filter((d) => !!d.binItemId) ?? [];

/** One page of them into the bin, through their kind's own command. */
async function putPage(
  workspaceId: string,
  kind: Exclude<BinKind, 'appointment'>,
  ids: string[],
): Promise<Binned[]> {
  const api = apiBrowser();
  switch (kind) {
    case 'person':
      return binnedOf(
        unwrap(
          await api.POST('/v1/commands/person.delete', { body: { workspaceId, personIds: ids } }),
        ),
      );
    case 'conversation':
      return binnedOf(
        unwrap(
          await api.POST('/v1/commands/conversation.delete', {
            body: { workspaceId, conversationIds: ids },
          }),
        ),
      );
    case 'lead':
      return binnedOf(
        unwrap(await api.POST('/v1/commands/lead.delete', { body: { workspaceId, leadIds: ids } })),
      );
    case 'company':
      return binnedOf(
        unwrap(
          await api.POST('/v1/commands/company.delete', {
            body: { workspaceId, companyIds: ids },
          }),
        ),
      );
    case 'custom_record':
      return binnedOf(
        unwrap(
          await api.POST('/v1/commands/custom_record.delete', {
            body: { workspaceId, customRecordIds: ids },
          }),
        ),
      );
    case 'invoice':
      return binnedOf(
        unwrap(
          await api.POST('/v1/commands/invoice.delete', {
            body: { workspaceId, invoiceIds: ids },
          }),
        ),
      );
  }
}

async function putInBin(
  workspaceId: string,
  kind: BinKind,
  ids: readonly string[],
  tell: boolean,
): Promise<Binned[]> {
  const binned: Binned[] = [];
  if (kind === 'appointment') {
    for (const appointmentId of ids)
      binned.push(
        ...binnedOf(
          unwrap(
            await apiBrowser().POST('/v1/commands/appointment.delete', {
              body: { workspaceId, appointmentId, notify: tell },
            }),
          ),
        ),
      );
    return binned;
  }
  for (const part of pages(ids)) binned.push(...(await putPage(workspaceId, kind, part)));
  return binned;
}

/**
 * Undo, from the note that says they were deleted (1 Dec 2026): each comes back out of the bin as it was, and the page
 * hears which, to show them again.
 */
async function bringBack(
  workspaceId: string,
  binned: readonly Binned[],
  onRestored?: () => void,
): Promise<void> {
  try {
    let last: { kind: BinKind; name: string; joined: number } | null = null;
    for (const b of binned)
      last = unwrap(
        await apiBrowser().POST('/v1/commands/bin.restore', {
          body: { workspaceId, binItemId: b.binItemId },
        }),
      );
    if (binned.length === 1 && last) toast.success(binRestoredWords(last));
    else toast.success(UNDO_WORDS.restoredMany(binned.length));
    onRestored?.();
  } catch (e) {
    toast.error(errorMessage(e));
  }
}

/**
 * "Delete … for good?" for customers, conversations, a booking, a lead, a company, a record or an invoice (the Deleted
 * bin, 20261027000400, 20261027000800 and 20261027037500). It asks first what goes with them (bin.preview) and says so, names any that
 * can't go yet and why, and deletes the rest. A booking still to come is cancelled first, telling the customer
 * unless that's unticked, as Cancel does.
 */
export function DeleteDialog({
  workspaceId,
  kind,
  ids,
  names: given,
  open,
  onOpenChange,
  onDeleted,
  tellLabel = null,
  onRestored,
}: {
  workspaceId: string;
  kind: BinKind;
  ids: readonly string[];
  /** Their names (a conversation's customer), for the title while it asks what goes with them. */
  names: readonly string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What went in the bin. */
  onDeleted: (ids: string[]) => void;
  /** A booking: the tick box's words for telling its customers (calendar/cancel-dialog.tsx's `tellLabelOf`). */
  tellLabel?: string | null;
  /** Undo brought them back: the page shows them again. Left out, the page is drawn again from the server. */
  onRestored?: () => void;
}) {
  const router = useRouter();
  const [items, setItems] = useState<BinPreviewItem[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tell, setTell] = useState(true);
  const key = ids.join(',');

  useEffect(() => {
    if (!open || ids.length === 0) return;
    let stale = false;
    setItems(null);
    setFailed(null);
    setTell(true);
    preview(workspaceId, kind, ids).then(
      (found) => !stale && setItems(found),
      (e: unknown) => !stale && setFailed(errorMessage(e)),
    );
    return () => {
      stale = true;
    };
    // `key` stands for `ids`, which callers make afresh on every render.
  }, [open, workspaceId, kind, key]);

  const blocked = items?.filter((i) => i.rule) ?? [];
  const going = items?.filter((i) => !i.rule) ?? [];
  const names =
    items === null ? given : (going.length > 0 ? going : items).map((i) => i.name ?? '');
  const box = binDeleteBox(kind, names, binContentsTotal(going.map((i) => i.contents)));
  const upcoming = kind === 'appointment' && (going[0]?.contents.upcoming ?? 0) > 0;
  const several = ids.length > 1;

  async function confirm() {
    setBusy(true);
    try {
      const done = going.map((i) => i.id);
      const told = upcoming && tell && !!tellLabel;
      const binned = await putInBin(workspaceId, kind, done, told);
      toast.success(
        told
          ? BIN_WORDS.cancelledTold
          : binDeletedWords(
              kind,
              going.map((i) => i.name ?? ''),
            ),
        // Undo brings them straight back, unless the customer was already told their visit is off.
        told || binned.length === 0
          ? undefined
          : {
              duration: 8000,
              action: {
                label: UNDO_WORDS.undo,
                onClick: () =>
                  void bringBack(workspaceId, binned, onRestored ?? (() => router.refresh())),
              },
            },
      );
      onOpenChange(false);
      onDeleted(done);
    } catch (e) {
      toast.error(errorMessage(e));
      // Something changed since it was asked (a plan started billing, someone else deleted one): ask again.
      preview(workspaceId, kind, ids).then(setItems, () => undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={box.title}>
        <div className="mt-2 flex flex-col gap-2" data-testid="delete-dialog">
          {failed ? (
            <p className="text-[13px] text-danger-text" role="alert">
              {failed}
            </p>
          ) : items === null ? (
            <p className="text-[13px] text-text-3" aria-busy>
              {BIN_WORDS.checking(several)}
            </p>
          ) : (
            <>
              {going.length > 0
                ? box.lines.map((line) => (
                    <p key={line} className="text-[13px] text-text-2">
                      {line}
                    </p>
                  ))
                : null}
              {blocked.length > 0 ? (
                <Callout data-testid="delete-blocked">
                  <div className="flex flex-col gap-1">
                    {several ? <strong>{BIN_WORDS.blocked(blocked.length)}</strong> : null}
                    {blocked.map((b) => (
                      <span key={b.id}>{b.message}</span>
                    ))}
                  </div>
                </Callout>
              ) : null}
              {upcoming && tellLabel ? (
                <div className="mt-1">
                  <Checkbox
                    label={<span className="font-medium">{tellLabel}</span>}
                    checked={tell}
                    onChange={(e) => setTell(e.target.checked)}
                    data-testid="delete-tell"
                  />
                  <p className="ml-7 mt-0.5 text-xs text-text-3">
                    {tell
                      ? 'They hear that it’s cancelled, with the business’s number to pick a new time.'
                      : 'Nobody is told. Tell them yourself.'}
                  </p>
                </div>
              ) : null}
            </>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {BIN_WORDS.keep(several)}
          </Button>
          {going.length > 0 ? (
            <Button
              variant="danger"
              loading={busy}
              onClick={() => void confirm()}
              data-testid="delete-confirm"
            >
              {blocked.length > 0 ? BIN_WORDS.submitRest(going.length) : BIN_WORDS.submit}
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
