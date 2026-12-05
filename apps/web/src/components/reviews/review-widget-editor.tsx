'use client';
/**
 * One layout of reviews for the business's website (Reviews → On your website, HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md
 * part 4): which layout, which reviews, ones picked to go first, the Leave a review button, its look (a form's Design
 * choices: core's forms/design.ts), and the code to paste on the site. The preview beside it is worked out exactly as
 * the public page works it out (core's reviews/widgets.ts), from the newest reviews and each source's true totals.
 *
 * Saved with Save, and live on the website at once: there's no draft to publish, because a layout only ever shows
 * reviews that already are public.
 *
 * The embedding extras: a floating badge or a pop-up in a corner of every page (which corner), only reviews that
 * mention certain words or team members, how often it was seen and clicked on websites, and click-by-click steps for
 * the site builders (core's reviews/install.ts), with the WordPress plugin to download (lib/reviews/wp-plugin.ts).
 */
import {
  DEFAULT_FORM_DESIGN,
  designCornersOf,
  FORM_FONTS,
  FormDesign,
  formLook,
  isCornerLayout,
  mentionsMatcher,
  passesStars,
  pickWidgetReviews,
  REVIEW_WIDGET_BUILDERS,
  REVIEW_WIDGET_CORNER_WORDS,
  REVIEW_WIDGET_MAX_KEYWORDS,
  REVIEW_WIDGET_MAX_PINNED,
  REVIEW_WIDGET_SEEN_DAYS,
  reviewPagePath,
  reviewWidgetPath,
  reviewWidgetShortcode,
  reviewWidgetSnippet,
  widgetFilterWords,
  widgetSummaryOf,
  type FormDesignColors,
  type FormDesignInput,
  type ReviewSourceName,
  type ReviewWidgetCornerName,
  type ReviewWidgetLayoutName,
} from '@hfos/core';
import { ArrowUp, Download, ExternalLink, Monitor, Pin, Smartphone, Star, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Choice,
  DESIGN_TOKEN,
  FontSelect,
  KitNote,
  Labelled,
  MatchWebsite,
  Section,
  shownColour,
  SwitchRow,
  type FormBrand,
} from '@/components/forms/design-panel';
import { FormLookFrame } from '@/components/forms/form-look';
import { ColorChoice } from '@/components/settings/chat-look-parts';
import { askFirstText } from '@/components/ui/ask-first';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { CopyField } from '@/components/ui/copy-field';
import { Field, Hint } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { LeaveGuard } from '@/components/ui/leave-guard';
import { RadioCard } from '@/components/ui/radio-card';
import { Segmented } from '@/components/ui/segmented';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { ReviewWidgetCandidate, ReviewWidgetGetOut } from '@/lib/api/types';
import { useOrigin, usePublicOrigin } from '@/lib/use-origin';
import { cn } from '@/lib/utils';
import { ReviewWidgetView, WIDGET_LAYOUTS } from './review-widget-view';

/** What each colour is called on a layout of reviews, and what "Automatic" means for it. */
const COLOURS: readonly {
  key: keyof FormDesignColors;
  title: string;
  auto: string;
  hint?: string;
}[] = [
  {
    key: 'button',
    title: 'Buttons',
    auto: 'Your colour',
    hint: 'Leave a review, the arrows and the dots.',
  },
  { key: 'buttonText', title: 'Words on buttons', auto: 'Automatic' },
  {
    key: 'background',
    title: 'Background',
    auto: 'Automatic',
    hint: 'Automatic is see-through on your website, so the reviews sit on the site’s own background.',
  },
  { key: 'text', title: 'Words', auto: 'Automatic' },
  { key: 'field', title: 'Cards', auto: 'Automatic', hint: 'Behind each review.' },
  { key: 'fieldBorder', title: 'Card edges', auto: 'Automatic' },
];

const SOURCES: readonly { value: ReviewSourceName; label: string }[] = [
  { value: 'google', label: 'Google' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'own', label: 'Your review page' },
];

const COUNTS = [3, 6, 9, 12, 18, 24, 36, 50] as const;

interface Draft {
  name: string;
  layout: ReviewWidgetLayoutName;
  sources: ReviewSourceName[];
  minStars: number;
  wordsOnly: boolean;
  maxCount: number;
  pinned: string[];
  keywords: string[];
  corner: ReviewWidgetCornerName;
  leaveReview: boolean;
  design: FormDesign | null;
  /** As typed, with commas: saved as exact addresses. */
  sites: string;
}

const draftOf = (w: ReviewWidgetGetOut['widget']): Draft => ({
  name: w.name,
  layout: w.layout,
  sources: [...w.sources],
  minStars: w.minStars,
  wordsOnly: w.wordsOnly,
  maxCount: w.maxCount,
  pinned: [...w.pinned],
  keywords: [...w.keywords],
  corner: w.corner,
  leaveReview: w.leaveReview,
  design: w.design,
  sites: w.embedOrigins.join(', '),
});

/** "37 times", "once". */
const timesWords = (n: number) => (n === 1 ? 'once' : `${n.toLocaleString('en-US')} times`);

const sitesOf = (typed: string) =>
  typed
    .split(/[\s,]+/)
    .map((o) => o.trim())
    .filter(Boolean);

/** A review in a list here: its stars or thumb, who, and the start of what they said. */
function ReviewLine({ r }: { r: ReviewWidgetCandidate }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="flex items-center gap-1.5 text-[13px] font-medium">
        {r.rating !== null ? (
          <span className="inline-flex items-center gap-0.5 text-amber-500">
            {r.rating}
            <Star className="size-3 fill-current" aria-hidden />
          </span>
        ) : (
          <span className="text-text-3">
            {r.sentiment === 'positive' ? 'Recommends' : 'Doesn’t'}
          </span>
        )}
        <span className="truncate">{r.authorName?.trim() || 'A customer'}</span>
      </span>
      {r.body ? <span className="truncate text-[12.5px] text-text-3">{r.body}</span> : null}
    </span>
  );
}

export function ReviewWidgetEditor({
  workspaceId,
  initial,
  brand,
  business,
  brandedOrigin,
  canManage,
  team,
}: {
  workspaceId: string;
  initial: ReviewWidgetGetOut;
  brand: FormBrand;
  business: string;
  /** Their own domain when one is serving (M17): the layout's address in the code is on it. */
  brandedOrigin: string | null;
  canManage: boolean;
  /** The team's first names, for "That mention" (customers name who helped them). */
  team: readonly string[];
}) {
  const router = useRouter();
  const saved = useMemo(() => draftOf(initial.widget), [initial.widget]);
  const [draft, setDraft] = useState<Draft>(saved);
  const [busy, setBusy] = useState(false);
  const [where, setWhere] = useState<'website' | 'page'>('website');
  const [device, setDevice] = useState<'computer' | 'phone'>('computer');
  const [word, setWord] = useState('');
  const [builder, setBuilder] = useState<string>(REVIEW_WIDGET_BUILDERS[0]!.key);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const design = draft.design ?? DEFAULT_FORM_DESIGN;
  const setDesign = (p: Partial<FormDesignInput>) =>
    setDraft((d) => {
      const base = d.design ?? DEFAULT_FORM_DESIGN;
      return {
        ...d,
        design: FormDesign.parse({
          ...base,
          ...p,
          colors: { ...base.colors, ...p.colors },
          button: { ...base.button, ...p.button },
        }),
      };
    });
  const shownLook = formLook(design, { businessColor: brand.color, kit: brand.kit }).vars;
  const fonts =
    FORM_FONTS.some((f) => f.name === design.font) || !design.font
      ? FORM_FONTS
      : [...FORM_FONTS, { name: design.font, weights: '', kind: 'sans' as const }];

  // The preview, worked out as the public page works it out.
  const candidates = initial.candidates;
  const shown = pickWidgetReviews(candidates, draft);
  const summary = widgetSummaryOf(initial.totals, draft.sources);
  const mentions = mentionsMatcher(draft.keywords);
  const fits = (r: ReviewWidgetCandidate) =>
    !r.hidden &&
    draft.sources.includes(r.provider) &&
    passesStars(r, draft.minStars) &&
    (!draft.wordsOnly || !!r.body?.trim()) &&
    mentions(r.body);
  const keywordsFull = draft.keywords.length >= REVIEW_WIDGET_MAX_KEYWORDS;
  const addWord = (typed: string) => {
    const k = typed.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!k || keywordsFull) return;
    if (draft.keywords.some((x) => x.toLocaleLowerCase() === k.toLocaleLowerCase())) return;
    patch({ keywords: [...draft.keywords, k] });
  };
  const teamToAdd = team.filter(
    (n) => !draft.keywords.some((x) => x.toLocaleLowerCase() === n.toLocaleLowerCase()),
  );
  const byId = new Map(candidates.map((r) => [r.id, r]));
  const pinned = draft.pinned.map((id) => byId.get(id)).filter((r) => !!r);
  const toPick = candidates.filter((r) => !draft.pinned.includes(r.id)).slice(0, 20);

  const origin = usePublicOrigin(brandedOrigin);
  const appOrigin = useOrigin();
  const site = initial.site;
  const path = site ? reviewWidgetPath(site, initial.widget.id) : null;
  const publicUrl = path && origin ? `${origin}${path}` : null;
  const snippet =
    publicUrl && appOrigin
      ? reviewWidgetSnippet({ publicUrl, appOrigin, name: draft.name, layout: draft.layout })
      : null;
  const inCorner = isCornerLayout(draft.layout);
  const savedInCorner = isCornerLayout(saved.layout);
  const guide = REVIEW_WIDGET_BUILDERS.find((b) => b.key === builder) ?? REVIEW_WIDGET_BUILDERS[0]!;
  const seen = initial.widget.seen;

  async function save() {
    setBusy(true);
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/review_widget.update', {
          body: {
            workspaceId,
            widgetId: initial.widget.id,
            name: draft.name,
            settings: {
              layout: draft.layout,
              sources: draft.sources,
              minStars: draft.minStars,
              wordsOnly: draft.wordsOnly,
              maxCount: draft.maxCount,
              pinned: draft.pinned,
              keywords: draft.keywords,
              corner: draft.corner,
              leaveReview: draft.leaveReview,
              design: draft.design,
              embedOrigins: sitesOf(draft.sites),
            },
          },
        }),
      );
      toast.success('Saved. It shows on your website now.');
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function takeDown() {
    if (
      !(await askFirstText(
        `Take “${draft.name}” off your website? Wherever its code is pasted, it stops showing. You can put it back from Reviews → On your website.`,
      ))
    )
      return;
    setBusy(true);
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/review_widget.archive', {
          body: { workspaceId, widgetId: initial.widget.id, archived: true },
        }),
      );
      toast.success('Taken off your website.');
      router.push(`/app/w/${workspaceId}/reviews`);
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(false);
    }
  }

  const off = !canManage || busy;

  return (
    <div className="@container" data-testid="review-widget-editor">
      <LeaveGuard dirty={dirty} />
      <div className="grid gap-4 @3xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <fieldset className="min-w-0 space-y-3" disabled={off}>
          <Section title="Name">
            <Field
              label="What you call it"
              htmlFor="widget-name"
              hint="For your list here, and for screen readers on your site."
            >
              <Input
                id="widget-name"
                value={draft.name}
                maxLength={80}
                onChange={(e) => patch({ name: e.target.value })}
                data-testid="widget-name"
              />
            </Field>
          </Section>

          <Section title="Layout">
            <div role="radiogroup" aria-label="Layout" className="flex flex-col gap-2">
              {WIDGET_LAYOUTS.map((l) => (
                <RadioCard
                  key={l.value}
                  selected={draft.layout === l.value}
                  onSelect={() => patch({ layout: l.value })}
                  title={l.label}
                  description={l.about}
                  testId={`widget-layout-${l.value}`}
                />
              ))}
            </div>
            {inCorner ? (
              <Labelled title="Corner">
                {(id) => (
                  <select
                    id={id}
                    value={draft.corner}
                    onChange={(e) => patch({ corner: e.target.value as ReviewWidgetCornerName })}
                    className="h-9 w-full rounded-control border border-border-strong bg-card px-2.5 text-sm"
                    data-testid="widget-corner"
                  >
                    {(['right', 'left'] as const).map((c) => (
                      <option key={c} value={c}>
                        {REVIEW_WIDGET_CORNER_WORDS[c]}
                      </option>
                    ))}
                  </select>
                )}
              </Labelled>
            ) : null}
            {inCorner !== savedInCorner ? (
              <Hint className="mt-0" data-testid="widget-new-code">
                {inCorner
                  ? 'This one sits in a corner of every page, so it has new code. After you save, paste the code under Add to your site in place of the old.'
                  : 'This one sits in a spot on a page, so it has new code. After you save, paste the code under Add to your site in place of the old.'}
              </Hint>
            ) : null}
          </Section>

          <Section title="Which reviews">
            <div>
              <p className="mb-1.5 text-[13px] font-medium">From</p>
              <div className="flex flex-col gap-2">
                {SOURCES.map((s) => {
                  const on = draft.sources.includes(s.value);
                  return (
                    <Checkbox
                      key={s.value}
                      label={s.label}
                      checked={on}
                      // At least one: a layout of nothing would be an empty box on the site.
                      disabled={on && draft.sources.length === 1}
                      onChange={() =>
                        patch({
                          sources: on
                            ? draft.sources.filter((x) => x !== s.value)
                            : [...draft.sources, s.value],
                        })
                      }
                      data-testid={`widget-source-${s.value}`}
                    />
                  );
                })}
              </div>
            </div>
            <Labelled title="Stars">
              {(id) => (
                <select
                  id={id}
                  value={draft.minStars}
                  onChange={(e) => patch({ minStars: Number(e.target.value) })}
                  className="h-9 w-full rounded-control border border-border-strong bg-card px-2.5 text-sm"
                  data-testid="widget-min-stars"
                >
                  <option value={1}>Any number of stars</option>
                  <option value={2}>2 stars and up</option>
                  <option value={3}>3 stars and up</option>
                  <option value={4}>4 stars and up</option>
                  <option value={5}>5 stars only</option>
                </select>
              )}
            </Labelled>
            <SwitchRow
              label="Only reviews with words"
              checked={draft.wordsOnly}
              onChange={(wordsOnly) => patch({ wordsOnly })}
              testId="widget-words-only"
            />
            <div>
              <p className="mb-1.5 text-[13px] font-medium">That mention</p>
              {draft.keywords.length ? (
                <ul className="mb-2 flex flex-wrap gap-1.5" data-testid="widget-keywords">
                  {draft.keywords.map((k) => (
                    <li
                      key={k}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-card-2 py-0.5 pl-2.5 pr-1 text-[12.5px]"
                    >
                      {k}
                      <button
                        type="button"
                        aria-label={`Stop looking for ${k}`}
                        onClick={() => patch({ keywords: draft.keywords.filter((x) => x !== k) })}
                        className="flex size-5 items-center justify-center rounded-full text-text-3 hover:bg-card-3 hover:text-text"
                      >
                        <X className="size-3" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="flex gap-2">
                <Input
                  value={word}
                  maxLength={40}
                  placeholder="A word, like fast or friendly"
                  aria-label="A word or name to look for"
                  disabled={keywordsFull}
                  onChange={(e) => setWord(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    addWord(word);
                    setWord('');
                  }}
                  data-testid="widget-keyword"
                />
                <Button
                  variant="secondary"
                  onClick={() => {
                    addWord(word);
                    setWord('');
                  }}
                  disabled={!word.trim() || keywordsFull}
                  data-testid="widget-keyword-add"
                >
                  Add
                </Button>
              </div>
              {teamToAdd.length && !keywordsFull ? (
                <select
                  value=""
                  onChange={(e) => addWord(e.target.value)}
                  aria-label="Add a team member"
                  className="mt-2 h-9 w-full rounded-control border border-border-strong bg-card px-2.5 text-sm"
                  data-testid="widget-keyword-team"
                >
                  <option value="">Add a team member…</option>
                  {teamToAdd.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              ) : null}
              <Hint>
                Only reviews that mention one of these, as whole words: “Mike” finds “Mike’s” but
                not “Mikey”. Leave it empty to show any.
              </Hint>
            </div>
            <Labelled title="How many at most">
              {(id) => (
                <select
                  id={id}
                  value={draft.maxCount}
                  onChange={(e) => patch({ maxCount: Number(e.target.value) })}
                  className="h-9 w-full rounded-control border border-border-strong bg-card px-2.5 text-sm"
                  data-testid="widget-max-count"
                >
                  {COUNTS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              )}
            </Labelled>
            <Hint className="mt-0" data-testid="widget-honest-note">
              The average and count at the top are always every review from these places, whatever
              you show. A layout showing some stars says so under them.
            </Hint>
          </Section>

          <Section title="Go first">
            <p className="-mt-2 text-[12.5px] text-text-3">
              Pick reviews to show before the newest. They still follow the settings above.
            </p>
            {pinned.length ? (
              <ol className="flex flex-col gap-1.5" data-testid="widget-pinned">
                {pinned.map((r, i) => (
                  <li
                    key={r.id}
                    className={cn(
                      'flex items-center gap-2 rounded-control border border-border p-2',
                      !fits(r) && 'opacity-60',
                    )}
                  >
                    <span className="w-4 text-center text-[12px] text-text-3">{i + 1}</span>
                    <ReviewLine r={r} />
                    {!fits(r) ? (
                      <span className="shrink-0 text-[11.5px] text-text-3">Not shown</span>
                    ) : null}
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Move up"
                      disabled={i === 0}
                      onClick={() => {
                        const next = [...draft.pinned];
                        const at = next.indexOf(r.id);
                        [next[at - 1], next[at]] = [next[at]!, next[at - 1]!];
                        patch({ pinned: next });
                      }}
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Don’t put it first"
                      onClick={() => patch({ pinned: draft.pinned.filter((x) => x !== r.id) })}
                    >
                      <X className="size-4" />
                    </Button>
                  </li>
                ))}
              </ol>
            ) : null}
            {toPick.length ? (
              <ul
                className="flex max-h-72 flex-col gap-1 overflow-y-auto"
                data-testid="widget-pick"
              >
                {toPick.map((r) => (
                  <li
                    key={r.id}
                    className={cn(
                      'flex items-center gap-2 rounded-control p-1.5',
                      r.hidden && 'opacity-60',
                    )}
                  >
                    <ReviewLine r={r} />
                    {r.hidden ? (
                      <span className="shrink-0 text-[11.5px] text-text-3">
                        Hidden from your website
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={draft.pinned.length >= REVIEW_WIDGET_MAX_PINNED}
                        onClick={() => patch({ pinned: [...draft.pinned, r.id] })}
                        data-testid="widget-pin"
                      >
                        <Pin className="size-3.5" aria-hidden />
                        Put first
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-text-2">No reviews yet to pick from.</p>
            )}
          </Section>

          <Section title="Button">
            <SwitchRow
              label="Leave a review"
              checked={draft.leaveReview}
              onChange={(leaveReview) => patch({ leaveReview })}
              testId="widget-leave-review-switch"
            />
            <Hint className="mt-0">
              Opens your review page, where Google is offered too once it’s connected.
            </Hint>
          </Section>

          <MatchWebsite
            workspaceId={workspaceId}
            suggested={sitesOf(draft.sites)[0] ?? brand.website ?? ''}
            matched={design.matched}
            onMatched={(m) => setDesign(m.design)}
            route="/v1/reviews/website-style"
            then="Check it here, then save."
          />
          <Section title="Colours">
            <Segmented
              ariaLabel="Light or dark"
              value={design.scheme}
              onChange={(scheme) => setDesign({ scheme })}
              options={[
                { value: 'light', label: 'Light', testId: 'design-light' },
                { value: 'dark', label: 'Dark', testId: 'design-dark' },
              ]}
            />
            {COLOURS.map((c) => (
              <ColorChoice
                key={c.key}
                title={c.title}
                autoLabel={c.auto}
                value={design.colors[c.key]}
                shownAuto={shownColour(shownLook[DESIGN_TOKEN[c.key]])}
                onChange={(next) => setDesign({ colors: { [c.key]: next } })}
                testId={`design-color-${c.key}`}
                brandColors={brand.colors}
                hint={c.hint}
              />
            ))}
          </Section>

          <Section title="Font and shape">
            <Labelled title="Font">
              {(id) => (
                <FontSelect
                  id={id}
                  value={design.font}
                  kit={brand.kit}
                  fonts={fonts}
                  onChange={(font) => setDesign({ font })}
                />
              )}
            </Labelled>
            <Choice
              title="Text size"
              value={design.textSize}
              onChange={(textSize) => setDesign({ textSize })}
              options={[
                ['small', 'Small'],
                ['medium', 'Medium'],
                ['large', 'Large'],
              ]}
              testId="design-size"
            />
            <Choice
              title="Corners"
              value={designCornersOf(design, brand.kit)}
              onChange={(corners) => setDesign({ corners })}
              options={[
                ['square', 'Square'],
                ['slight', 'Slightly round'],
                ['round', 'Round'],
              ]}
              testId="design-corners"
            />
            <KitNote
              following={design.corners === null}
              onFollow={() => setDesign({ corners: null })}
              testId="design-corners-kit"
            />
            <Choice
              title="Space between parts"
              value={design.spacing}
              onChange={(spacing) => setDesign({ spacing })}
              options={[
                ['compact', 'Less'],
                ['normal', 'Normal'],
                ['roomy', 'More'],
              ]}
              testId="design-spacing"
            />
            <Choice
              title="Button style"
              value={design.button.style}
              onChange={(style) => setDesign({ button: { style } })}
              options={[
                ['filled', 'Filled'],
                ['outline', 'Outlined'],
              ]}
              testId="design-button"
            />
            {draft.design ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => patch({ design: null })}
                data-testid="design-reset"
              >
                Start over from your brand kit
              </Button>
            ) : null}
          </Section>

          <Section title="Add to your site">
            <p className="-mt-2 text-[12.5px] text-text-3" data-testid="widget-seen">
              {seen.views
                ? `Seen on websites ${timesWords(seen.views)} and clicked ${timesWords(seen.clicks)} in the last ${REVIEW_WIDGET_SEEN_DAYS} days.`
                : `Not seen on a website in the last ${REVIEW_WIDGET_SEEN_DAYS} days.`}
            </p>
            {path ? (
              <>
                <Field
                  label="Sites allowed to show it"
                  htmlFor="widget-sites"
                  hint="Like example.com, with commas between them. The www version is added for you. Empty means it shows on no website yet."
                >
                  <Input
                    id="widget-sites"
                    placeholder="example.com"
                    value={draft.sites}
                    onChange={(e) => patch({ sites: e.target.value })}
                    data-testid="widget-sites"
                  />
                </Field>
                {snippet ? (
                  <CopyField value={snippet} label="Copy the code" copied="Copied the code" />
                ) : null}
                <Hint className="mt-0">
                  {inCorner
                    ? 'Paste it once, where your site keeps code for every page. It sits in the corner you picked and stays out of the way. Save first, and list the site above, or the site can’t show it.'
                    : 'Paste it where the reviews go, in an HTML or embed block. Its box grows to fit. Save first, and list the site above, or the site can’t show it.'}
                </Hint>
                <Labelled title="Your site is on">
                  {(id) => (
                    <select
                      id={id}
                      value={guide.key}
                      onChange={(e) => setBuilder(e.target.value)}
                      className="h-9 w-full rounded-control border border-border-strong bg-card px-2.5 text-sm"
                      data-testid="widget-builder"
                    >
                      {REVIEW_WIDGET_BUILDERS.map((b) => (
                        <option key={b.key} value={b.key}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  )}
                </Labelled>
                <ol
                  className="list-decimal space-y-1 pl-5 text-[13px] text-text-2"
                  data-testid="widget-builder-steps"
                >
                  {(inCorner ? guide.corner : guide.inPage).map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                {guide.key === 'wordpress' ? (
                  <>
                    <a
                      href="/embed/v1/handsfreeos-reviews.zip"
                      download
                      className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-text"
                      data-testid="widget-wp-plugin"
                    >
                      <Download className="size-3.5" aria-hidden /> Download the WordPress plugin
                    </a>
                    {publicUrl ? (
                      inCorner ? (
                        <CopyField
                          value={publicUrl}
                          label="Copy the address"
                          copied="Copied the address"
                        />
                      ) : (
                        <CopyField
                          value={reviewWidgetShortcode(publicUrl)}
                          label="Copy the shortcode"
                          copied="Copied the shortcode"
                        />
                      )
                    ) : null}
                  </>
                ) : null}
                {publicUrl ? (
                  <a
                    href={publicUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-text"
                  >
                    Open it on its own <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                ) : null}
              </>
            ) : (
              <p className="text-[13px] text-text-2" data-testid="widget-no-site">
                Your pages don’t have a web address yet, so there’s no code to paste. Set one in
                Settings → Calendars → Booking site.
              </p>
            )}
          </Section>

          {canManage ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-danger-text"
              onClick={() => void takeDown()}
              data-testid="widget-take-down"
            >
              Take it off my website
            </Button>
          ) : null}
        </fieldset>

        {/* First when there's no room beside the choices, and it stays in view while they're scrolled. */}
        <div className="order-first min-w-0 @3xl:sticky @3xl:top-4 @3xl:order-none @3xl:self-start">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Segmented
              ariaLabel="Where it shows"
              value={where}
              onChange={setWhere}
              options={[
                { value: 'website', label: 'On your website', testId: 'widget-on-website' },
                { value: 'page', label: 'On a white page', testId: 'widget-on-page' },
              ]}
            />
            <Segmented
              ariaLabel="Computer or phone"
              value={device}
              onChange={setDevice}
              options={[
                {
                  value: 'computer',
                  label: 'Computer',
                  icon: <Monitor className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />,
                  testId: 'widget-computer',
                },
                {
                  value: 'phone',
                  label: 'Phone',
                  icon: <Smartphone className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />,
                  testId: 'widget-phone',
                },
              ]}
            />
          </div>
          {/* On a website: a stand-in page in the stripes a see-through layout shows through. */}
          <div
            className={cn(
              'rounded-card border border-border p-4',
              where === 'website'
                ? 'bg-[repeating-linear-gradient(45deg,var(--card-2)_0_10px,var(--card)_10px_20px)]'
                : 'bg-white',
            )}
          >
            <div
              className={cn('mx-auto', device === 'phone' ? 'max-w-[390px]' : 'w-full')}
              data-testid="widget-preview"
            >
              <FormLookFrame
                design={draft.design}
                businessColor={brand.color}
                kit={brand.kit}
                logo={brand.logo}
                embedded={where === 'website'}
              >
                <ReviewWidgetView
                  layout={draft.layout}
                  reviews={shown}
                  summary={summary}
                  filter={widgetFilterWords(draft)}
                  business={business}
                  leaveReviewHref={draft.leaveReview && site ? reviewPagePath(site) : null}
                  allHref={null}
                  corner={draft.corner}
                />
              </FormLookFrame>
            </div>
          </div>
          {candidates.some((r) => r.hidden) ? (
            <p className="mt-2 text-[12.5px] text-text-3">
              Reviews you hid from your website on Reviews never show here or on your site.
            </p>
          ) : null}
          <div className="mt-3 flex items-center justify-end gap-3">
            <span className="text-[12.5px] text-text-3">
              {dirty
                ? 'Not saved yet.'
                : 'Saved. Changes show on your website as soon as you save.'}
            </span>
            {canManage ? (
              <Button
                onClick={() => void save()}
                loading={busy}
                disabled={!dirty || !draft.name.trim()}
                data-testid="widget-save"
              >
                Save
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
