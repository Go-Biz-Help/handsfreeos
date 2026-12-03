'use client';
/**
 * The rest of the brand kit (HANDSFREEOS_DESIGN_TOOLS_IMPLEMENTATION_PLAN.md, part 1), under the logo and colour in
 * Settings → Workspace: its font and corners, and Match my website, which fills the colour, font and corners from the
 * business's site at once, its social links (part 5), which email footers show, and its license number (part 7), at
 * the bottom of its customers' pages with the social links. Forms, booking pages and the rest that haven't picked
 * their own follow these. Each change is kept at once by `look.set`.
 *
 * The bigger kit (HANDSFREEOS_DESIGN_STUDIO_IMPLEMENTATION_PLAN.md, part 8) is here too: a font for headings, more
 * colours beside the main one, and more logos beside the main one, each uploaded and made ready the way the main one
 * is.
 */
import {
  FORM_DEFAULT_FONT,
  FORM_FONTS,
  LOOK_CORNERS,
  LOOK_LICENSE_MOST,
  LOOK_MORE_COLORS_MAX,
  LOOK_MORE_LOGOS_MAX,
  LOOK_SOCIAL_NAMES,
  LOOK_SOCIALS_MAX,
  LOOK_WAIT_MS,
  LOOK_WORDS,
  moreLogoMaking,
  siteNameOf,
  socialKindOf,
  socialUrlOf,
  type BusinessLook,
  type LookSocialLink,
} from '@hfos/core';
import { ImageUp, Loader2, Plus, Wand2, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Callout } from '@/components/ai-team/parts';
import { Button } from '@/components/ui/button';
import { FieldError, Hint } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { errorMessage } from '@/lib/api/client';
import { logoSrc } from '@/lib/look';
import { LOOK_ACCEPT, lookActions } from '@/lib/look-actions';

const M = LOOK_WORDS.more;
/** While one more logo is made ready, the page is asked again this often. */
const POLL_MS = 4_000;
/** A colour picked with the picker is kept once it has stopped moving for this long. */
const PICK_MS = 500;

const CORNER_WORDS: Record<(typeof LOOK_CORNERS)[number], string> = {
  square: 'Square',
  slight: 'Slightly round',
  round: 'Round',
};

export function BrandKitExtras({
  workspaceId,
  look,
  website,
  canChange,
  onChanged,
}: {
  workspaceId: string;
  look: BusinessLook;
  website: string | null;
  canChange: boolean;
  onChanged: () => void;
}) {
  const actions = useMemo(() => lookActions(workspaceId), [workspaceId]);
  const [given, setGiven] = useState<{ from: BusinessLook; look: BusinessLook } | null>(null);
  const shown = given && given.from === look ? given.look : look;
  const [site, setSite] = useState(
    shown.matched?.site ? siteNameOf(shown.matched.site) : website ? siteNameOf(website) : '',
  );
  const [busy, setBusy] = useState<'match' | 'kit' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fontId = useId();
  const headingId = useId();
  const siteId = useId();
  const font = shown.font?.name ?? null;
  const fonts =
    !font || FORM_FONTS.some((f) => f.name === font)
      ? FORM_FONTS
      : [...FORM_FONTS, { name: font, weights: '', kind: 'sans' as const }];
  // The heading font, unless it's the very font the rest is in: that's "Same as your font".
  const heading =
    shown.headingFont && shown.headingFont.name !== (font ?? FORM_DEFAULT_FONT)
      ? shown.headingFont.name
      : null;
  const headingFonts =
    !heading || FORM_FONTS.some((f) => f.name === heading)
      ? FORM_FONTS
      : [...FORM_FONTS, { name: heading, weights: '', kind: 'sans' as const }];

  async function keep(kit: Parameters<typeof actions.setKit>[0], done: string): Promise<boolean> {
    setBusy('kit');
    setError(null);
    try {
      setGiven({ from: look, look: await actions.setKit(kit) });
      toast.success(done, { id: 'brand-kit' });
      onChanged();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function match() {
    setBusy('match');
    setError(null);
    try {
      const found = await actions.readWebsite(site.trim() || null);
      const next = await actions.setKit({
        ...(found.color ? { color: found.color } : {}),
        font: found.font,
        ...(found.corners ? { corners: found.corners } : {}),
        matchedSite: found.site,
      });
      setGiven({ from: look, look: next });
      toast.success(`Matched to ${siteNameOf(found.site)}.`, { id: 'brand-kit' });
      if (found.fontNote) toast.message(found.fontNote);
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-5 space-y-4 border-t border-border pt-5" data-testid="brand-kit">
      {canChange ? (
        <div>
          <label htmlFor={siteId} className="block text-[13px] font-medium">
            Match my website
          </label>
          <p className="mb-2 mt-0.5 text-[12.5px] text-text-3">
            Copies its button colour, font and corners into your brand kit. You can change anything
            after.
          </p>
          <div className="flex gap-2">
            <Input
              id={siteId}
              value={site}
              placeholder="yourwebsite.com"
              onChange={(e) => setSite(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void match();
              }}
              data-testid="brand-kit-match-site"
            />
            <Button
              variant="secondary"
              onClick={() => void match()}
              loading={busy === 'match'}
              data-testid="brand-kit-match"
            >
              <Wand2 className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              Match
            </Button>
          </div>
          {shown.matched ? (
            <Hint>
              Matched to {siteNameOf(shown.matched.site)} on{' '}
              {new Date(shown.matched.at).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              })}
              .
            </Hint>
          ) : null}
        </div>
      ) : null}

      <div>
        <label htmlFor={fontId} className="block text-[13px] font-medium">
          Font
        </label>
        <Select
          id={fontId}
          className="mt-1.5"
          value={font ?? FORM_DEFAULT_FONT}
          disabled={!canChange || busy !== null}
          onChange={(e) =>
            void keep(
              { font: e.target.value === FORM_DEFAULT_FONT ? null : e.target.value },
              'Font saved',
            )
          }
          data-testid="brand-kit-font"
        >
          {fonts.map((f) => (
            <option key={f.name} value={f.name}>
              {f.name === FORM_DEFAULT_FONT ? `${f.name} (HandsFreeOS’s)` : f.name}
            </option>
          ))}
        </Select>
      </div>

      <div>
        <label htmlFor={headingId} className="block text-[13px] font-medium">
          {M.headingFont}
        </label>
        <Select
          id={headingId}
          className="mt-1.5"
          value={heading ?? ''}
          disabled={!canChange || busy !== null}
          onChange={(e) => void keep({ headingFont: e.target.value || null }, M.headingFontSaved)}
          data-testid="brand-kit-heading-font"
        >
          <option value="">{M.sameFont}</option>
          {headingFonts
            .filter((f) => f.name !== (font ?? FORM_DEFAULT_FONT))
            .map((f) => (
              <option key={f.name} value={f.name}>
                {f.name === FORM_DEFAULT_FONT ? `${f.name} (HandsFreeOS’s)` : f.name}
              </option>
            ))}
        </Select>
        <Hint>{M.headingFontHint}</Hint>
      </div>

      <div data-testid="brand-kit-corners">
        <p className="mb-1.5 text-[13px] font-medium">Corners</p>
        <Segmented
          ariaLabel="Corners"
          value={shown.corners?.value ?? 'slight'}
          onChange={(corners) => {
            if (!canChange || busy) return;
            void keep({ corners: corners === 'slight' ? null : corners }, 'Corners saved');
          }}
          options={LOOK_CORNERS.map((c) => ({
            value: c,
            label: CORNER_WORDS[c],
            testId: `brand-kit-corners-${c}`,
          }))}
        />
      </div>
      <Hint className="mt-0">
        Forms, booking pages and your website chat use these until they pick their own font and
        corners.
      </Hint>
      <FieldError>{error}</FieldError>
      <MoreColors
        main={shown.color?.hex ?? null}
        colors={shown.moreColors?.list ?? []}
        canChange={canChange}
        busy={busy !== null}
        onSave={(list, done) => keep({ moreColors: list }, done)}
      />
      <MoreLogos
        workspaceId={workspaceId}
        look={shown}
        canChange={canChange}
        busy={busy !== null}
        onKit={keep}
        onGiven={(next) => setGiven({ from: look, look: next })}
        onChanged={onChanged}
      />
      <SocialLinks
        links={shown.socials?.links ?? []}
        canChange={canChange}
        busy={busy !== null}
        onSave={(list, done) => keep({ socials: list }, done)}
      />
      <LicenseNumber
        license={shown.license?.text ?? null}
        canChange={canChange}
        busy={busy !== null}
        onSave={(license, done) => keep({ license }, done)}
      />
    </div>
  );
}

/**
 * The business's colours beside its main one (the bigger kit): each a swatch that can be taken off, and one more
 * added with the colour picker. They're offered wherever a colour is picked; buttons stay in the main colour.
 */
function MoreColors({
  main,
  colors,
  canChange,
  busy,
  onSave,
}: {
  main: string | null;
  colors: readonly string[];
  canChange: boolean;
  busy: boolean;
  onSave: (list: string[], done: string) => Promise<boolean>;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  // The colour being picked, over the list it's added to: shown until the page brings the list with it in.
  const [picking, setPicking] = useState<{ hex: string; at: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const full = colors.length >= LOOK_MORE_COLORS_MAX;

  /** One go with the picker adds one colour: moving it again changes that colour, and doesn't add another. */
  function pick(hex: string) {
    const at = picking?.at ?? colors.length;
    setPicking({ hex, at });
    setProblem(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const list = [...colors];
      list[at] = hex;
      if (hex === main || list.indexOf(hex) !== at) {
        setPicking(null);
        setProblem(M.colorThere);
        return;
      }
      void onSave(list, M.colorAdded);
    }, PICK_MS);
  }

  return (
    <div className="border-t border-border pt-4" data-testid="brand-kit-more-colors">
      <p className="text-[13px] font-medium">{M.colors}</p>
      <p className="mb-2 mt-0.5 text-[12.5px] text-text-3">{M.colorsHint}</p>
      <div className="flex flex-wrap items-center gap-2.5">
        {colors.map((c) => (
          <span
            key={c}
            className="inline-flex items-center gap-1.5 rounded-full border border-border py-1 pl-1 pr-1.5"
            data-testid="brand-kit-more-color"
          >
            <span
              className="h-6 w-6 flex-none rounded-full border border-[color-mix(in_oklab,var(--text)_16%,transparent)]"
              style={{ background: c }}
              aria-hidden
            />
            <span className="font-mono text-xs text-text-2">{c}</span>
            {canChange ? (
              <button
                type="button"
                aria-label={M.removeColor(c)}
                title={M.removeColor(c)}
                disabled={busy}
                onClick={() => {
                  setPicking(null);
                  void onSave(
                    colors.filter((x) => x !== c),
                    M.colorRemoved,
                  );
                }}
                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-text-3 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed"
                data-testid="brand-kit-more-color-remove"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            ) : null}
          </span>
        ))}
        {canChange && !full ? (
          <label
            className="relative inline-flex h-8 w-8 flex-none cursor-pointer items-center justify-center rounded-full border border-dashed border-border-strong text-text-3 focus-within:ring-[3px] focus-within:ring-ring"
            title={M.addColor}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            <input
              type="color"
              value={picking?.hex ?? main ?? '#2d69d8'}
              disabled={busy}
              // Opening the picker starts a new colour; moving it about after that changes the one just added.
              onClick={() => setPicking(null)}
              onChange={(e) => pick(e.target.value.toLowerCase())}
              onBlur={() => setPicking(null)}
              className="absolute inset-0 cursor-pointer opacity-0"
              aria-label={M.addColor}
              data-testid="brand-kit-more-color-add"
            />
          </label>
        ) : null}
      </div>
      {full && canChange ? <Hint>{M.colorsFull(LOOK_MORE_COLORS_MAX)}</Hint> : null}
      <FieldError>{problem}</FieldError>
    </div>
  );
}

/**
 * The business's logos beside its main one (the bigger kit): a white one for dark backgrounds, a small mark. Each is
 * uploaded and made ready the way the main logo is, and can be taken off or made the main logo. Design Studio offers
 * them; the business's pages and emails keep using the main one.
 */
function MoreLogos({
  workspaceId,
  look,
  canChange,
  busy,
  onKit,
  onGiven,
  onChanged,
}: {
  workspaceId: string;
  look: BusinessLook;
  canChange: boolean;
  busy: boolean;
  onKit: (kit: { removeMoreLogo?: string; mainLogo?: string }, done: string) => Promise<boolean>;
  /** The look an upload gave back, shown until the page brings it again. */
  onGiven: (look: BusinessLook) => void;
  onChanged: () => void;
}) {
  const actions = useMemo(() => lookActions(workspaceId), [workspaceId]);
  const file = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const logos = look.moreLogos?.list ?? [];
  const making = moreLogoMaking(look, new Date(now));

  // While the worker makes it ready: ask again, and stop saying so once it's been long enough.
  const ask = useRef(onChanged);
  ask.current = onChanged;
  useEffect(() => {
    if (!making) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      ask.current();
    }, POLL_MS);
    const stop = setTimeout(() => setNow(Date.now()), LOOK_WAIT_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [making]);

  // "Logo added" when the one the worker was making arrives.
  const was = useRef({ making, count: logos.length });
  useEffect(() => {
    if (was.current.making && !making && logos.length > was.current.count)
      toast.success(M.logoAdded, { id: 'brand-kit' });
    was.current = { making, count: logos.length };
  }, [making, logos.length]);

  async function upload(files: FileList | null) {
    const picture = files?.[0];
    if (!picture || uploading || busy) return;
    setUploading(true);
    setError(null);
    try {
      onGiven(await actions.upload(picture, 'more'));
      setNow(Date.now());
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  const problem = look.moreLogoProblem && !making ? look.moreLogoProblem.message : null;
  const full = logos.length >= LOOK_MORE_LOGOS_MAX;

  return (
    <div className="border-t border-border pt-4" data-testid="brand-kit-more-logos">
      <p className="text-[13px] font-medium">{M.logos}</p>
      <p className="mb-2 mt-0.5 text-[12.5px] text-text-3">{M.logosHint}</p>
      {logos.length ? (
        <ul className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {logos.map((l, i) => (
            <li
              key={l.path}
              className="flex items-center gap-3 rounded-control border border-border p-2"
              data-testid="brand-kit-more-logo"
            >
              {/* A mid grey behind it, so a white logo and a dark one both show. */}
              <span className="flex h-14 w-20 flex-none items-center justify-center rounded-[6px] bg-[#9aa1ad] p-1.5">
                <img
                  src={logoSrc(l.path)}
                  alt={M.logoAlt(i + 2)}
                  className="max-h-full max-w-full object-contain"
                />
              </span>
              {canChange ? (
                <span className="flex min-w-0 flex-col items-start gap-0.5">
                  {l.light ? (
                    // Too light to show on white, where the main logo stands.
                    <span
                      className="px-2 py-1 text-[12.5px] text-text-3"
                      data-testid="brand-kit-more-logo-dark"
                    >
                      {M.forDark}
                    </span>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy || uploading}
                      onClick={() => void onKit({ mainLogo: l.path }, M.madeMain)}
                      data-testid="brand-kit-more-logo-main"
                    >
                      {M.makeMain}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy || uploading}
                    onClick={() => void onKit({ removeMoreLogo: l.path }, M.logoRemoved)}
                    data-testid="brand-kit-more-logo-remove"
                  >
                    {M.removeLogo}
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {making ? (
        <p
          className="mb-2 flex items-center gap-2 text-[13.5px] text-text-2"
          data-testid="brand-kit-more-logo-making"
        >
          <Loader2 className="h-4 w-4 flex-none animate-spin" strokeWidth={2} />
          {M.makingLogo}
        </p>
      ) : null}
      {canChange ? (
        !look.logo ? (
          <Hint className="mt-0">{M.needMain}</Hint>
        ) : full ? (
          <Hint className="mt-0">{M.logosFull}</Hint>
        ) : (
          <>
            <input
              ref={file}
              type="file"
              accept={LOOK_ACCEPT}
              className="sr-only"
              aria-label={M.addLogo}
              data-testid="brand-kit-more-logo-file"
              onChange={(e) => {
                void upload(e.target.files);
                e.target.value = '';
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => file.current?.click()}
              loading={uploading}
              disabled={busy || uploading || making}
              data-testid="brand-kit-more-logo-add"
            >
              <ImageUp className="h-4 w-4" strokeWidth={1.75} />
              {M.addLogo}
            </Button>
          </>
        )
      ) : null}
      {problem ? (
        <div className="mt-2">
          <Callout tone="danger" testId="brand-kit-more-logo-problem">
            {problem}
          </Callout>
        </div>
      ) : null}
      <FieldError>{error}</FieldError>
    </div>
  );
}

/**
 * The business's license number (design tools, part 7): at the bottom of its customers' invoices, estimates, documents
 * to sign and appointment pages, with its address and social links. Contractors often need it on paperwork.
 */
function LicenseNumber({
  license,
  canChange,
  busy,
  onSave,
}: {
  license: string | null;
  canChange: boolean;
  busy: boolean;
  onSave: (license: string | null, done: string) => Promise<boolean>;
}) {
  const inputId = useId();
  const [typed, setTyped] = useState(license ?? '');
  const changed = typed.trim() !== (license ?? '');
  return (
    <div className="border-t border-border pt-4" data-testid="brand-kit-license">
      <label htmlFor={inputId} className="block text-[13px] font-medium">
        License number
      </label>
      <p className="mb-2 mt-0.5 text-[12.5px] text-text-3">
        Shown at the bottom of your invoices, estimates, documents to sign and appointment pages,
        with your address and social links. Leave it empty if you don’t have one.
      </p>
      <div className="flex gap-2">
        <Input
          id={inputId}
          value={typed}
          maxLength={LOOK_LICENSE_MOST}
          placeholder="TX HVAC Lic. TACLA12345C"
          disabled={!canChange}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && changed)
              void onSave(
                typed.trim() || null,
                typed.trim() ? 'License number saved' : 'License number removed',
              );
          }}
          data-testid="brand-kit-license-input"
        />
        {canChange ? (
          <Button
            variant="secondary"
            disabled={!changed || busy}
            onClick={() =>
              void onSave(
                typed.trim() || null,
                typed.trim() ? 'License number saved' : 'License number removed',
              )
            }
            data-testid="brand-kit-license-save"
          >
            Save
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The business's social links (design tools, part 5): Facebook, Instagram and the rest, each named for its site. Email
 * footers show them, and later its customers' pages. Each change saves the whole list.
 */
function SocialLinks({
  links,
  canChange,
  busy,
  onSave,
}: {
  links: readonly LookSocialLink[];
  canChange: boolean;
  busy: boolean;
  onSave: (list: string[], done: string) => Promise<boolean>;
}) {
  const inputId = useId();
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const urls = links.map((l) => l.url);

  async function add() {
    const url = socialUrlOf(typed);
    if (!url) {
      setProblem('Type a web address, like facebook.com/yourbusiness.');
      return;
    }
    if (urls.includes(url)) {
      setProblem('That link is already here.');
      return;
    }
    setProblem(null);
    if (await onSave([...urls, url], `${LOOK_SOCIAL_NAMES[socialKindOf(url)]} link saved`))
      setTyped('');
  }

  return (
    <div className="border-t border-border pt-4" data-testid="brand-kit-socials">
      <label htmlFor={inputId} className="block text-[13px] font-medium">
        Social links
      </label>
      <p className="mb-2 mt-0.5 text-[12.5px] text-text-3">
        Your Facebook page, Instagram and the rest. Your email footers and your customers’ pages
        show them.
      </p>
      {links.length ? (
        <ul className="mb-2 divide-y divide-border rounded-control border border-border">
          {links.map((l) => (
            <li
              key={l.url}
              className="flex items-center gap-3 px-3 py-2"
              data-testid="brand-kit-social"
            >
              <span className="w-[86px] flex-none text-[13px] font-medium">
                {LOOK_SOCIAL_NAMES[l.kind]}
              </span>
              <a
                href={l.url}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 flex-1 truncate text-[13px] text-text-2 hover:underline"
              >
                {l.url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}
              </a>
              {canChange ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void onSave(
                      urls.filter((u) => u !== l.url),
                      `${LOOK_SOCIAL_NAMES[l.kind]} link removed`,
                    )
                  }
                  data-testid="brand-kit-social-remove"
                >
                  Remove
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canChange && links.length < LOOK_SOCIALS_MAX ? (
        <div className="flex gap-2">
          <Input
            id={inputId}
            value={typed}
            placeholder="facebook.com/yourbusiness"
            onChange={(e) => {
              setTyped(e.target.value);
              setProblem(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && typed.trim()) void add();
            }}
            invalid={!!problem}
            data-testid="brand-kit-social-input"
          />
          <Button
            variant="secondary"
            onClick={() => void add()}
            disabled={!typed.trim() || busy}
            data-testid="brand-kit-social-add"
          >
            Add a link
          </Button>
        </div>
      ) : null}
      <FieldError>{problem}</FieldError>
    </div>
  );
}
