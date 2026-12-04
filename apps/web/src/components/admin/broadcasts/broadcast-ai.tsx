'use client';
/**
 * Admin → Broadcasts → writing one → Write with AI (core's broadcasts/write.ts; the owner's ask, 3 Dec 2026).
 *
 * - **Write it**: say what you want to tell people, and the AI writes the subject, the notification title, the message
 *   and the button's words (only when there's a button link).
 * - **Improve it**: what's in the boxes, changed as you ask, or made clearer when you don't say how. Shorter,
 *   Friendlier, Clearer and Fix spelling ask in one press.
 * - **The AI's version** shows under it. Use this puts it in the boxes, where it's saved like anything typed; Try
 *   again asks the same once more; Keep mine puts it away. Nothing changes until Use this.
 *
 * The worker asks the AI (POST /v1/admin/broadcasts/write), for staff who manage broadcasts only.
 */
import {
  BROADCAST_WORDS as W,
  BROADCAST_WRITE_ASK_MAX,
  BROADCAST_WRITE_QUICK,
  type BroadcastKind,
  type BroadcastWriteInput,
  type BroadcastWriteMode,
  type BroadcastWriteOutput,
  type BroadcastWriteQuick,
} from '@hfos/core';
import { Sparkles } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FieldError, Hint, Label } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api/client';
import { workerPost } from '@/lib/api/worker';

/** What's in the editor's boxes now: what the AI improves, and how the broadcast goes out. */
export interface BroadcastAiFields {
  readonly kind: BroadcastKind;
  readonly sendEmail: boolean;
  readonly sendApp: boolean;
  readonly subject: string;
  readonly title: string;
  readonly notificationText: string;
  readonly body: string;
  readonly buttonLabel: string;
  readonly buttonUrl: string;
}

const QUICK = Object.keys(BROADCAST_WRITE_QUICK) as BroadcastWriteQuick[];

type Busy = BroadcastWriteMode | BroadcastWriteQuick | 'again' | null;

export function BroadcastAi({
  fields,
  onUse,
}: {
  fields: BroadcastAiFields;
  onUse: (written: BroadcastWriteOutput) => void;
}) {
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState<BroadcastWriteOutput | null>(null);
  const [asked, setAsked] = useState<BroadcastWriteInput | null>(null);
  const hasText = !!`${fields.subject}${fields.title}${fields.body}`.trim();

  const run = async (request: BroadcastWriteInput, why: Busy) => {
    setBusy(why);
    setError(null);
    try {
      const written = await workerPost<BroadcastWriteOutput>('/v1/admin/broadcasts/write', request);
      setVersion(written);
      setAsked(request);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const write = (mode: BroadcastWriteMode, quick?: BroadcastWriteQuick) => {
    const said = quick ? BROADCAST_WRITE_QUICK[quick] : ask.trim();
    if (mode === 'write' && !said) return setError(W.ai.needAsk);
    if (mode === 'improve' && !hasText) return setError(W.ai.needText);
    const {
      kind,
      sendEmail,
      sendApp,
      subject,
      title,
      notificationText,
      body,
      buttonLabel,
      buttonUrl,
    } = fields;
    void run(
      {
        mode,
        ask: said,
        kind,
        sendEmail,
        sendApp,
        subject,
        title,
        notificationText,
        body,
        buttonLabel,
        buttonUrl,
      },
      quick ?? mode,
    );
  };

  const use = () => {
    if (!version) return;
    onUse(version);
    setVersion(null);
    toast.success(W.ai.used);
  };

  return (
    <div
      className="flex flex-col gap-3 rounded-menu border border-border bg-card-2 p-3.5"
      data-testid="broadcast-ai"
    >
      <p className="flex items-center gap-1.5 text-[14px] font-semibold">
        <Sparkles className="h-4 w-4 text-accent" strokeWidth={1.75} aria-hidden />
        {W.ai.title}
      </p>
      <div>
        <Label htmlFor="broadcast-ai-ask">{hasText ? W.ai.askImprove : W.ai.askWrite}</Label>
        <Textarea
          id="broadcast-ai-ask"
          value={ask}
          rows={2}
          maxLength={BROADCAST_WRITE_ASK_MAX}
          placeholder={hasText ? W.ai.placeholderImprove : W.ai.placeholderWrite}
          onChange={(e) => {
            setAsk(e.target.value);
            setError(null);
          }}
          data-testid="broadcast-ai-ask"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={hasText ? 'secondary' : 'primary'}
          onClick={() => write('write')}
          loading={busy === 'write'}
          disabled={busy !== null && busy !== 'write'}
          data-testid="broadcast-ai-write"
        >
          {W.ai.write}
        </Button>
        {hasText ? (
          <>
            <Button
              size="sm"
              onClick={() => write('improve')}
              loading={busy === 'improve'}
              disabled={busy !== null && busy !== 'improve'}
              data-testid="broadcast-ai-improve"
            >
              {W.ai.improve}
            </Button>
            {QUICK.map((q) => (
              <Button
                key={q}
                size="sm"
                variant="ghost"
                onClick={() => write('improve', q)}
                loading={busy === q}
                disabled={busy !== null && busy !== q}
                data-testid={`broadcast-ai-quick-${q}`}
              >
                {W.ai.quick[q]}
              </Button>
            ))}
          </>
        ) : null}
      </div>
      <FieldError>{error}</FieldError>

      {version ? (
        <div
          className="flex flex-col gap-3 rounded-control border border-border bg-card p-3.5"
          data-testid="broadcast-ai-version"
        >
          <div>
            <p className="text-[13.5px] font-semibold">{W.ai.yours}</p>
            <Hint className="mt-0.5">{W.ai.yoursAbout}</Hint>
          </div>
          <dl className="flex flex-col gap-2.5 text-[13.5px]">
            {fields.sendEmail && version.subject ? (
              <Part label={W.subject} testId="broadcast-ai-version-subject">
                {version.subject}
              </Part>
            ) : null}
            {fields.sendApp && version.title ? (
              <Part label={W.notificationTitle} testId="broadcast-ai-version-title">
                {version.title}
              </Part>
            ) : null}
            {fields.sendApp && version.notificationText ? (
              <Part label={W.notificationText} testId="broadcast-ai-version-notification-text">
                {version.notificationText}
              </Part>
            ) : null}
            <Part label={W.body} testId="broadcast-ai-version-body">
              <span className="whitespace-pre-wrap">{version.body}</span>
            </Part>
            {version.buttonLabel ? (
              <Part label={W.buttonLabel} testId="broadcast-ai-version-button">
                {version.buttonLabel}
              </Part>
            ) : null}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={use} disabled={busy !== null} data-testid="broadcast-ai-use">
              {W.ai.use}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => asked && void run(asked, 'again')}
              loading={busy === 'again'}
              disabled={!asked || (busy !== null && busy !== 'again')}
              data-testid="broadcast-ai-again"
            >
              {W.ai.again}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setVersion(null)}
              disabled={busy !== null}
              data-testid="broadcast-ai-keep"
            >
              {W.ai.keep}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Part({ label, testId, children }: { label: string; testId: string; children: ReactNode }) {
  return (
    <div data-testid={testId}>
      <dt className="text-[12px] font-medium uppercase tracking-wide text-text-3">{label}</dt>
      <dd className="mt-0.5 break-words">{children}</dd>
    </div>
  );
}
