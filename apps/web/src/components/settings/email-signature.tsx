'use client';
/**
 * Email signatures (core's messaging/signature.ts, 20261027038000). A person's own: a plain text box, an HTML box for
 * what a signature maker gives, and a preview of how customers see it. Settings → Email shows it as a card, the Account
 * page for someone who can't open Settings → Email, and the guided email setup's optional last question uses the same
 * boxes and preview (`SignatureFields`, with the HTML box behind a switch there). The preview draws what the worker sends (core's look/email.ts) in a frame
 * that runs nothing; the server cleans the HTML before it's kept and says what it took out. A team address's or shared
 * mailbox's own (`TeamSignature`) sits on its row in Settings → Email, with the same boxes.
 */
import {
  EMAIL_SIGNATURE_HTML_MAX,
  EMAIL_SIGNATURE_TEXT_MAX,
  EMAIL_SIGNATURE_WORDS as W,
  emailSignatureHtml,
  emailSignatureKindWords,
  type SignatureRemovedKind,
} from '@hfos/core';
import { ShieldCheck } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FieldError, Hint } from '@/components/ui/field';
import { Segmented } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { LeaveGuard } from '@/components/ui/leave-guard';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { cn } from '@/lib/utils';

export interface SignatureDraft {
  readonly text: string;
  readonly html: string;
}

/** The preview's document: an email's words, then the signature as the worker draws it. */
function previewDoc(draft: SignatureDraft, which: 'html' | 'text'): string {
  const sig =
    which === 'html'
      ? emailSignatureHtml({ text: draft.text, html: draft.html.trim() || null })
      : emailSignatureHtml({ text: draft.text || '', html: null });
  // Nothing runs in it and nothing from it reaches the page: sandbox="" (no scripts, no forms, no same origin).
  return (
    '<!doctype html><html><head><meta charset="utf-8"><base target="_blank">' +
    '<style>html,body{margin:0;background:#fff}body{padding:14px 16px;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#191d25;overflow-wrap:anywhere}img{max-width:100%;height:auto}.words{color:#6b7280;font-style:italic}</style>' +
    `</head><body><p class="words" style="margin:0">${W.previewWords}</p>${sig || `<p style="margin:16px 0 0;color:#9ca3af">${W.previewEmpty}</p>`}</body></html>`
  );
}

/** The plain text box, the HTML box and the preview, for Settings and the guided setup alike. */
export function SignatureFields({
  draft,
  onChange,
  disabled,
  htmlSwitch,
  stacked = false,
  testIdPrefix = 'signature',
  problems,
  below,
}: {
  draft: SignatureDraft;
  onChange: (next: SignatureDraft) => void;
  disabled?: boolean;
  /** The guided setup folds the HTML box away behind "I have an HTML signature too" until they say they have one. */
  htmlSwitch?: { readonly on: boolean; readonly onChange: (on: boolean) => void };
  /** One column, the preview under the boxes: inside a narrow card. */
  stacked?: boolean;
  testIdPrefix?: string;
  /** What's wrong with either box, by `text` or `html`. */
  problems?: { readonly text?: string | undefined; readonly html?: string | undefined };
  /** Under the boxes (what cleaning took out). */
  below?: ReactNode;
}) {
  const hasHtml = !!draft.html.trim();
  const htmlOpen = htmlSwitch ? htmlSwitch.on : true;
  const [which, setWhich] = useState<'html' | 'text'>('html');
  const shown = hasHtml && htmlOpen ? which : 'text';
  const doc = useMemo(
    () => previewDoc(htmlOpen ? draft : { ...draft, html: '' }, shown),
    [draft, shown, htmlOpen],
  );
  return (
    <div className={cn('grid grid-cols-1 items-start gap-5', !stacked && 'lg:grid-cols-2')}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${testIdPrefix}-text`} className="text-[13.5px] font-semibold">
            {W.textLabel} <span className="font-normal text-text-3">· {W.optional}</span>
          </label>
          <Textarea
            id={`${testIdPrefix}-text`}
            rows={4}
            value={draft.text}
            maxLength={EMAIL_SIGNATURE_TEXT_MAX}
            placeholder={W.textPlaceholder}
            disabled={disabled}
            onChange={(e) => onChange({ ...draft, text: e.target.value })}
            invalid={!!problems?.text}
            data-testid={`${testIdPrefix}-text`}
          />
          {problems?.text ? (
            <FieldError>{problems.text}</FieldError>
          ) : (
            <Hint className="mt-0">{W.textHelp}</Hint>
          )}
        </div>
        {htmlSwitch ? (
          <label className="flex items-start gap-2.5 text-[13.5px]">
            <Switch
              checked={htmlSwitch.on}
              onChange={htmlSwitch.onChange}
              label={W.guidedHtmlToggle}
              disabled={disabled}
              testId={`${testIdPrefix}-html-switch`}
            />
            <span>
              <span className="font-semibold">{W.guidedHtmlToggle}</span>{' '}
              <span className="text-text-3">· {W.optional}</span>
              <span className="mt-0.5 block text-[13px] text-text-2">{W.guidedHtmlAbout}</span>
            </span>
          </label>
        ) : null}
        {htmlOpen ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor={`${testIdPrefix}-html`} className="text-[13.5px] font-semibold">
                {W.htmlLabel} <span className="font-normal text-text-3">· {W.optional}</span>
              </label>
              <span className="text-[12.5px] text-text-3">{W.htmlHelp}</span>
            </div>
            <Textarea
              id={`${testIdPrefix}-html`}
              rows={6}
              value={draft.html}
              maxLength={EMAIL_SIGNATURE_HTML_MAX}
              placeholder={W.htmlPlaceholder}
              spellCheck={false}
              disabled={disabled}
              onChange={(e) => onChange({ ...draft, html: e.target.value })}
              invalid={!!problems?.html}
              className="bg-card-2 font-mono text-[12.5px] leading-[1.55] max-md:text-[13px]"
              data-testid={`${testIdPrefix}-html`}
            />
            {problems?.html ? <FieldError>{problems.html}</FieldError> : null}
          </div>
        ) : null}
        {below}
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex min-h-8 items-center justify-between gap-3">
          <span className="text-[13.5px] font-semibold">{W.preview}</span>
          {hasHtml && htmlOpen ? (
            <Segmented
              ariaLabel={W.preview}
              value={which}
              onChange={setWhich}
              options={[
                { value: 'html', label: W.previewHtml, testId: `${testIdPrefix}-preview-html` },
                { value: 'text', label: W.previewText, testId: `${testIdPrefix}-preview-text` },
              ]}
            />
          ) : null}
        </div>
        <div className="overflow-hidden rounded-card border border-border bg-white">
          <iframe
            title={W.preview}
            srcDoc={doc}
            sandbox=""
            className="block h-[200px] w-full bg-white"
            data-testid={`${testIdPrefix}-preview`}
          />
        </div>
        <Hint className="mt-0">{W.previewNote}</Hint>
      </div>
    </div>
  );
}

/** What cleaning took out of the HTML, after a save. */
export function SignatureTookOut({
  removed,
}: {
  removed: Readonly<Partial<Record<SignatureRemovedKind, number>>> | null;
}) {
  const words = removed ? W.tookOut(removed) : null;
  if (!words) return null;
  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-menu bg-warning-soft px-3 py-2.5 text-[13px] text-warning-text"
      data-testid="signature-took-out"
    >
      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
      <span>
        <span className="font-semibold">{words}</span>
        {removed?.picture ? ` ${W.pictures}` : null}
      </span>
    </div>
  );
}

/** Settings → Email's card, and the Account page's: the boxes, the switch, Save and Remove it. */
export function EmailSignatureCard({
  workspaceId,
  initial,
  account,
  className,
}: {
  workspaceId: string;
  initial: { text: string; html: string; auto: boolean; saved: boolean };
  /** On the Account page: its own words, for someone who can't open Settings → Email. */
  account?: boolean;
  className?: string;
}) {
  const [kept, setKept] = useState(initial);
  const [draft, setDraft] = useState<SignatureDraft>({ text: initial.text, html: initial.html });
  const [auto, setAuto] = useState(initial.auto);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Partial<Record<SignatureRemovedKind, number>> | null>(
    null,
  );
  const dirty = draft.text !== kept.text || draft.html !== kept.html || auto !== kept.auto;
  const empty = !draft.text.trim() && !draft.html.trim();

  async function save(next: { text: string; html: string }, which: 'save' | 'remove') {
    setBusy(which);
    setError(null);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/email_signature.save', {
          body: { workspaceId, text: next.text, html: next.html, auto },
        }),
      );
      setKept({ text: out.text, html: out.html, auto: out.auto, saved: out.kept });
      setDraft({ text: out.text, html: out.html });
      setAuto(out.auto);
      setRemoved(out.removed);
      toast.success(out.kept ? W.saved : W.removed, { id: 'email-signature' });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={cn('flex flex-col gap-5', className)} data-testid="email-signature">
      <LeaveGuard dirty={dirty} />
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{W.title}</h2>
        <p className="mt-1 text-[13px] text-text-2">{account ? W.accountAbout : W.about}</p>
      </div>
      <SignatureFields
        draft={draft}
        onChange={(d) => {
          setDraft(d);
          setRemoved(null);
        }}
        disabled={busy !== null}
        below={<SignatureTookOut removed={removed} />}
      />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <label className="flex items-center gap-2.5 text-[13.5px]">
          <Switch
            checked={auto}
            onChange={setAuto}
            label={W.auto}
            disabled={busy !== null}
            testId="signature-auto"
          />
          <span>
            {W.auto} <span className="text-text-3">· {W.autoHelp}</span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {kept.saved ? (
            <Button
              variant="secondary"
              onClick={() => void save({ text: '', html: '' }, 'remove')}
              disabled={busy !== null}
              loading={busy === 'remove'}
              data-testid="signature-remove"
            >
              {W.remove}
            </Button>
          ) : null}
          <Button
            onClick={() => void save(draft, 'save')}
            disabled={!dirty || busy !== null || (empty && !kept.saved)}
            loading={busy === 'save'}
            data-testid="signature-save"
          >
            {W.save}
          </Button>
        </div>
      </div>
      <FieldError>{error}</FieldError>
    </div>
  );
}

/**
 * A team address's or shared mailbox's own signature (the owner, 29 Nov 2026: "the team emails should have one used
 * for it"), on its row in Settings → Email: a line saying what it has, and the same boxes and preview when opened.
 * Whoever writes from the address signs with it.
 */
export function TeamSignature({
  workspaceId,
  address,
  of,
  initial,
  onChanged,
  testIdPrefix,
}: {
  workspaceId: string;
  /** office@bayou.com, or the mailbox's address: named in the words. */
  address: string;
  of: { readonly emailAddressId: string } | { readonly mailboxConnectionId: string };
  initial: SignatureDraft | null | undefined;
  onChanged?: () => void;
  testIdPrefix: string;
}) {
  const start = initial ?? { text: '', html: '' };
  const [kept, setKept] = useState<SignatureDraft>(start);
  const [draft, setDraft] = useState<SignatureDraft>(start);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Partial<Record<SignatureRemovedKind, number>> | null>(
    null,
  );
  const has = !!(kept.text.trim() || kept.html.trim());
  const dirty = draft.text !== kept.text || draft.html !== kept.html;
  const empty = !draft.text.trim() && !draft.html.trim();

  async function save(next: SignatureDraft, which: 'save' | 'remove') {
    setBusy(which);
    setError(null);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/email_team_signature.save', {
          body: { workspaceId, ...of, text: next.text, html: next.html },
        }),
      );
      setKept({ text: out.text, html: out.html });
      setDraft({ text: out.text, html: out.html });
      setRemoved(out.removed);
      toast.success(out.kept ? W.teamSaved(address) : W.teamRemoved(address), {
        id: `team-signature-${address}`,
      });
      // Nothing was taken out: there's nothing more to read, so it closes.
      if (!out.kept || !W.tookOut(out.removed)) setOpen(false);
      onChanged?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  if (!open)
    return (
      <div
        className="flex flex-wrap items-center justify-between gap-2"
        data-testid={`${testIdPrefix}`}
      >
        <span className="text-[13px]">
          <span className="font-semibold">{W.teamLabel}</span>{' '}
          <span className="text-text-2" data-testid={`${testIdPrefix}-kind`}>
            · {has ? emailSignatureKindWords(kept) : W.teamNone}
          </span>
        </span>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setDraft(kept);
            setRemoved(null);
            setError(null);
            setOpen(true);
          }}
          data-testid={`${testIdPrefix}-open`}
        >
          {has ? W.teamChange : W.teamAdd}
        </Button>
      </div>
    );

  return (
    <div className="flex flex-col gap-4" data-testid={`${testIdPrefix}`}>
      <LeaveGuard dirty={dirty} />
      <div>
        <h3 className="text-[14.5px] font-semibold">{W.teamTitle(address)}</h3>
        <p className="mt-0.5 text-[13px] text-text-2">{W.teamAbout(address)}</p>
      </div>
      <SignatureFields
        draft={draft}
        onChange={(d) => {
          setDraft(d);
          setRemoved(null);
        }}
        disabled={busy !== null}
        testIdPrefix={testIdPrefix}
        below={<SignatureTookOut removed={removed} />}
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {has ? (
          <Button
            variant="secondary"
            onClick={() => void save({ text: '', html: '' }, 'remove')}
            disabled={busy !== null}
            loading={busy === 'remove'}
            data-testid={`${testIdPrefix}-remove`}
          >
            {W.remove}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          onClick={() => {
            setDraft(kept);
            setOpen(false);
          }}
          disabled={busy !== null}
          data-testid={`${testIdPrefix}-cancel`}
        >
          {W.cancel}
        </Button>
        <Button
          onClick={() => void save(draft, 'save')}
          disabled={!dirty || busy !== null || (empty && !has)}
          loading={busy === 'save'}
          data-testid={`${testIdPrefix}-save`}
        >
          {W.save}
        </Button>
      </div>
      <FieldError>{error}</FieldError>
    </div>
  );
}
