'use client';
/**
 * The business's own review page (/r/<site>, HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 1).
 *
 * Stars first. 4 or 5: "Post on Google" when the business has a review link, and "Write it here". 1 to 3: a box to
 * tell the business privately, with a public review here and Google still offered under it. Google is never held
 * back from anybody (the owner's pick, 2026-12-04): Google forbids asking only happy customers.
 *
 * Through a customer's personal link (part 2) it says hello by first name, tells the business they opened it and
 * when they went on to Google, and sends the link with what they write, so it's tied to the ask.
 */
import { isHappy, REVIEW_PAGE_WORDS as W } from '@hfos/core';
import { ExternalLink, Star } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Turnstile } from '@/components/booking/turnstile';
import { Button, buttonClassName } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { TURNSTILE_SITE_KEY } from '@/lib/api/public-booking';
import { noteAsk, sendReview } from '@/lib/api/public-reviews';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';

type Step = 'stars' | 'happy' | 'write' | 'private' | 'done';
type Done = 'public' | 'private' | 'google';

function StarPicker({ value, onPick }: { value: number; onPick: (n: number) => void }) {
  const [hover, setHover] = useState(0);
  const lit = hover || value;
  return (
    <div
      role="radiogroup"
      aria-label={W.pickStars}
      className="flex items-center justify-center gap-1.5"
      onMouseLeave={() => setHover(0)}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={W.starLabel(n)}
          data-testid={`review-star-${n}`}
          onMouseEnter={() => setHover(n)}
          onFocus={() => setHover(n)}
          onBlur={() => setHover(0)}
          onClick={() => onPick(n)}
          className="rounded-md p-1 outline-none transition-transform focus-visible:ring-2 focus-visible:ring-accent active:scale-95"
        >
          <Star
            className={cn(
              'size-10 transition-colors sm:size-11',
              n <= lit ? 'fill-amber-400 text-amber-400' : 'text-border-strong',
            )}
            aria-hidden
          />
        </button>
      ))}
    </div>
  );
}

export function PublicReview({
  site,
  business,
  googleLink,
  botCheck,
  ask = null,
}: {
  site: string;
  business: string;
  googleLink: string | null;
  botCheck: { siteKey: string | null } | null;
  /** The customer's personal link, when they came through one that checked out. */
  ask?: { token: string; firstName: string | null } | null;
}) {
  const [step, setStep] = useState<Step>('stars');
  const [rating, setRating] = useState(0);
  const [done, setDone] = useState<Done>('public');
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  /** The honeypot: hidden from people, irresistible to robots. */
  const [website, setWebsite] = useState('');
  const botSiteKey = botCheck ? (botCheck.siteKey ?? TURNSTILE_SITE_KEY) : null;
  const [botToken, setBotToken] = useState<string | null>(null);
  const [botFailed, setBotFailed] = useState(false);
  const [botReset, setBotReset] = useState(0);
  const askToken = ask?.token ?? null;
  const opened = useRef(false);

  // Opened in the customer's browser, not by a phone's link preview: said once, from here.
  useEffect(() => {
    if (!askToken || opened.current) return;
    opened.current = true;
    noteAsk(site, askToken, 'opened');
  }, [site, askToken]);

  function toGoogle() {
    if (askToken) noteAsk(site, askToken, 'google');
    setDone('google');
    setStep('done');
  }

  function pick(n: number) {
    setRating(n);
    setFailed(null);
    setStep(isHappy(n) ? (googleLink ? 'happy' : 'write') : 'private');
  }

  async function send(event: FormEvent<HTMLFormElement>, shared: boolean) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (k: string) => String(data.get(k) ?? '').trim() || null;
    setSending(true);
    setFailed(null);
    try {
      await sendReview(site, {
        rating,
        body: text('body'),
        name: text('name'),
        shared,
        email: text('email'),
        phone: text('phone'),
        website: website || undefined,
        turnstileToken: botToken ?? undefined,
        ask: askToken ?? undefined,
      });
      setDone(shared ? 'public' : 'private');
      setStep('done');
    } catch (e) {
      setFailed(e instanceof ApiError ? e.message : 'That didn’t send. Try again in a minute.');
      // Each check's token works once.
      setBotToken(null);
      setBotReset((n) => n + 1);
    } finally {
      setSending(false);
    }
  }

  const google = googleLink ? (
    <a
      href={googleLink}
      target="_blank"
      rel="noopener noreferrer"
      onClick={toGoogle}
      className={buttonClassName({ size: 'lg', className: 'w-full' })}
      data-testid="review-post-on-google"
    >
      {W.postOnGoogle}
      <ExternalLink className="size-4" aria-hidden />
    </a>
  ) : null;

  const botBox = botSiteKey ? (
    <div>
      <Turnstile
        siteKey={botSiteKey}
        onToken={(token) => {
          setBotToken(token);
          if (token) setBotFailed(false);
        }}
        onFailed={() => setBotFailed(true)}
        resetKey={botReset}
        invisible
      />
      {botFailed && !botToken ? (
        <p role="alert" className="mt-2 text-[13px] text-danger-text">
          We couldn’t check you’re a person just now. Reload the page and try again.
        </p>
      ) : null}
    </div>
  ) : null;

  const honeypot = (
    <label className="sr-only" aria-hidden="true">
      Website
      <input
        tabIndex={-1}
        autoComplete="off"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
      />
    </label>
  );

  const failedLine = failed ? (
    <p role="alert" className="text-[13px] text-danger-text" data-testid="review-failed">
      {failed}
    </p>
  ) : null;

  const blocked = sending || (botCheck !== null && !botToken);

  return (
    <div className="mx-auto w-full max-w-[480px] rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
      {step !== 'done' && (
        <>
          {ask?.firstName ? (
            <p className="mb-1 text-center text-[15px] text-text-2" data-testid="review-hello">
              {W.hello(ask.firstName)}
            </p>
          ) : null}
          <h1 className="mb-5 text-center text-[22px] font-semibold tracking-tight">
            {W.title(business)}
          </h1>
          <StarPicker value={rating} onPick={pick} />
          {step === 'stars' && (
            <p className="mt-3 text-center text-[13px] text-text-3">{W.pickStars}</p>
          )}
        </>
      )}

      {step === 'happy' && (
        <div className="mt-6 space-y-3 text-center" data-testid="review-happy">
          <p className="text-[16px] font-medium">{W.happyTitle}</p>
          <p className="text-[13px] text-text-2">{W.happyGoogle}</p>
          {google}
          <Button
            variant="ghost"
            className="w-full"
            onClick={() => setStep('write')}
            data-testid="review-write-here"
          >
            {W.writeHere}
          </Button>
        </div>
      )}

      {step === 'write' && (
        <form
          className="mt-6 space-y-4"
          onSubmit={(e) => void send(e, true)}
          data-testid="review-write"
        >
          <Field label={W.wordsLabel} htmlFor="review-body">
            <Textarea
              id="review-body"
              name="body"
              rows={4}
              maxLength={5000}
              placeholder={W.wordsPlaceholder}
            />
          </Field>
          <Field label={W.nameLabel} htmlFor="review-name" hint={W.nameHint}>
            <Input id="review-name" name="name" maxLength={120} autoComplete="name" />
          </Field>
          <Field label={W.emailLabel} htmlFor="review-email" hint={W.contactHint}>
            <Input
              id="review-email"
              name="email"
              type="email"
              maxLength={320}
              autoComplete="email"
            />
          </Field>
          {honeypot}
          {botBox}
          {failedLine}
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={blocked}
            data-testid="review-post"
          >
            {W.post}
          </Button>
          {/* Google is offered on every path, whatever the stars (the owner's pick). */}
          {googleLink ? (
            <a
              href={googleLink}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-center text-[13px] font-medium text-accent-text"
              onClick={toGoogle}
            >
              {W.postOnGoogle}
            </a>
          ) : null}
        </form>
      )}

      {step === 'private' && (
        <form
          className="mt-6 space-y-4"
          onSubmit={(e) => void send(e, false)}
          data-testid="review-private"
        >
          <div className="text-center">
            <p className="text-[16px] font-medium">{W.unhappyTitle}</p>
            <p className="mt-1 text-[13px] text-text-2">{W.unhappyIntro(business)}</p>
          </div>
          <Field label={W.privateLabel} htmlFor="review-private-body">
            <Textarea
              id="review-private-body"
              name="body"
              rows={4}
              required
              maxLength={5000}
              placeholder={W.privatePlaceholder}
            />
          </Field>
          <Field label={W.nameLabel} htmlFor="review-private-name">
            <Input id="review-private-name" name="name" maxLength={120} autoComplete="name" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={W.phoneLabel} htmlFor="review-private-phone">
              <Input
                id="review-private-phone"
                name="phone"
                type="tel"
                maxLength={40}
                autoComplete="tel"
              />
            </Field>
            <Field label={W.emailLabel} htmlFor="review-private-email">
              <Input
                id="review-private-email"
                name="email"
                type="email"
                maxLength={320}
                autoComplete="email"
              />
            </Field>
          </div>
          <p className="-mt-2 text-[12.5px] text-text-3">{W.contactPrivateHint}</p>
          {honeypot}
          {botBox}
          {failedLine}
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={blocked}
            data-testid="review-send-privately"
          >
            {W.sendPrivately}
          </Button>
          {/* The public ways stay right here: nobody is steered away from a review (the owner's pick). */}
          <div className="border-t border-border pt-4 text-center" data-testid="review-public-ways">
            <p className="text-[13px] text-text-2">{W.orPublic}</p>
            <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-2">
              <button
                type="button"
                className="text-[13px] font-medium text-accent-text"
                onClick={() => setStep('write')}
                data-testid="review-post-public-here"
              >
                {W.postPublicHere}
              </button>
              {googleLink ? (
                <a
                  href={googleLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[13px] font-medium text-accent-text"
                  data-testid="review-private-google"
                  onClick={toGoogle}
                >
                  {W.postOnGoogle}
                </a>
              ) : null}
            </div>
          </div>
        </form>
      )}

      {step === 'write' || step === 'private' || step === 'happy' ? (
        <button
          type="button"
          className="mt-4 block w-full text-center text-[13px] text-text-3 hover:text-text-2"
          onClick={() => {
            setStep('stars');
            setRating(0);
            setFailed(null);
          }}
        >
          {W.back}
        </button>
      ) : null}

      {step === 'done' && (
        <div className="py-4 text-center" data-testid="review-done">
          <p className="text-[22px] font-semibold tracking-tight">{W.thanksTitle}</p>
          <p className="mt-2 text-[14px] text-text-2">
            {done === 'private'
              ? W.thanksPrivate(business)
              : done === 'google'
                ? W.thanksGoogle
                : W.thanksPublic(business)}
          </p>
        </div>
      )}
    </div>
  );
}
