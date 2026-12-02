/**
 * What Design Studio's commands and queries share (docs/designstudio.md): its kind of record here, loading a design,
 * a design as its pages list one, and the business's brand kit and details as they are now. Server-only.
 */
import { rows, sql } from '@hfos/db/client';
import { formatPhone } from '../../../crm/phone';
import { HfosError } from '../../../errors';
import type { CommandContext, QueryContext } from '../../../kernel/types';
import { lookKitOf, lookOf } from '../../../look/look';
import { businessAddressOf } from '../../../onboarding-setup/address';
import type { BrandKit } from '../brand';
import { DESIGN_LIMITS, designColorOf, picturesIn, type DesignDoc } from '../doc';
import type { DesignRow } from '../schemas';
import { groupOf, sizeWords, type DesignUnit } from '../sizes';
import type { StarterFill } from '../starters/sketch';
import { DESIGN_REFUSALS } from '../words';

export type Ctx = CommandContext | QueryContext;

export const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});

/** Where a design opens, under the business's address. */
export const designPath = (designId: string) => `a/design/${designId}`;

/** The add-on's kind of record here: a design. Refused while the worker is still making it. */
export async function kindId(ctx: Ctx): Promise<string> {
  const [k] = await rows<{ id: string }>(
    ctx.tx,
    sql`select id from app.custom_record_types
        where workspace_id = ${ctx.scope.workspaceId!} and addon_id = 'design' and key = 'design_design'`,
  );
  if (!k) throw HfosError.rule('design_setting_up', 409, DESIGN_REFUSALS.settingUp);
  return k.id;
}

/** A design as the database answers one. */
export type DesignSqlRow = {
  id: string;
  name: string;
  template: boolean;
  size_key: string | null;
  unit: DesignUnit;
  width: number;
  height: number;
  pages: number;
  revision: number;
  preview_revision: number | null;
  /** When a person last changed it (`changed_at`): the table's own `updated_at` moves with every write. */
  updated_at: string;
  edited_by: string | null;
};

/** The columns every read of a design shares; `d` is its row, `r` its record, `u` whoever changed it last. */
export const DESIGN_COLUMNS = sql`d.record_id as id, r.name, d.template, d.size_key, d.unit,
  d.width::float8 as width, d.height::float8 as height, d.revision,
  case when jsonb_typeof(d.doc -> 'pages') = 'array' then jsonb_array_length(d.doc -> 'pages') else 1 end as pages,
  case when d.preview is null then null else d.preview_revision end as preview_revision,
  d.changed_at::text as updated_at,
  coalesce(nullif(btrim(u.full_name), ''), u.email::text) as edited_by`;

export const DESIGN_JOINS = sql`addon_design.designs d
  join app.custom_records r on r.id = d.record_id
  left join app.users u on u.id = d.edited_by`;

export const rowOut = (d: DesignSqlRow): DesignRow => {
  const size = { sizeKey: d.size_key, unit: d.unit, width: d.width, height: d.height };
  return {
    id: d.id,
    name: d.name,
    template: d.template,
    ...size,
    group: groupOf(size),
    size: sizeWords(size),
    pages: d.pages,
    revision: d.revision,
    previewRevision: d.preview_revision,
    updatedAt: new Date(d.updated_at).toISOString(),
    editedBy: d.edited_by,
  };
};

/** A design with its drawing, as its commands need it. */
export type Design = DesignSqlRow & {
  doc: DesignDoc;
  edited_by_id: string | null;
};

/** Loads a design of this business, locked for the change when asked; refused as gone when it isn't here. */
export async function loadDesign(
  ctx: Ctx,
  designId: string,
  opts: { readonly lock?: boolean } = {},
): Promise<Design> {
  const lock = opts.lock ? sql` for update of d` : sql``;
  const [d] = await rows<Design>(
    ctx.tx,
    sql`select ${DESIGN_COLUMNS}, d.doc, d.edited_by as edited_by_id
        from ${DESIGN_JOINS}
        where d.record_id = ${designId} and d.workspace_id = ${ctx.scope.workspaceId!}
          and r.archived_at is null${lock}`,
  );
  if (!d) throw HfosError.notFound(DESIGN_REFUSALS.gone);
  return d;
}

/** How big a drawing is as it's kept, in bytes. */
export const docBytes = (doc: DesignDoc): number =>
  new TextEncoder().encode(JSON.stringify(doc)).length;

/**
 * Refuses a drawing that can't be kept: one too big to save in one go, or one holding a picture that isn't this
 * business's own (every picture's place starts with the business it belongs to).
 */
export function checkDoc(ctx: Ctx, doc: DesignDoc): void {
  if (docBytes(doc) > DESIGN_LIMITS.docBytes)
    throw HfosError.rule('design_too_big', 413, DESIGN_REFUSALS.tooBig);
  const mine = `${ctx.scope.workspaceId!}/`;
  for (const p of picturesIn(doc))
    // A free stock photo is no business's own: it's kept as its address at the photo library, and nowhere else.
    if (p.from !== 'stock' && !p.path.startsWith(mine))
      throw HfosError.rule(
        'design_picture_not_yours',
        400,
        DESIGN_REFUSALS.notYourPicture(p.from === 'logo' ? 'logo' : 'picture'),
      );
}

// ------------------------------------------------------------------------------------------------ the brand kit

/** The business's own details, brand kit and line of work, as its settings hold them now. */
export interface KitNow {
  readonly business: {
    readonly name: string;
    readonly phone: string | null;
    readonly website: string | null;
    /** One line: "12 Oak St, Austin, TX 78701". */
    readonly address: string | null;
    readonly license: string | null;
  };
  readonly logo: { readonly path: string; readonly width: number; readonly height: number } | null;
  readonly color: string | null;
  readonly font: string | null;
  /** The font headings follow; null while it's the kit's font. */
  readonly headingFont: string | null;
  /** The kit's colors beside its main one, as a design keeps colors. */
  readonly moreColors: string[];
  /** The kit's logos beside its main one. */
  readonly moreLogos: { path: string; width: number; height: number }[];
  readonly timeZone: string;
  /** Core's id for its line of work (industries.ts). */
  readonly industry: string | null;
}

/** Reads the business's details and brand kit: what the editor offers, what a design follows, what a template wears. */
export const loadKit = (ctx: Ctx): Promise<KitNow> => readKit(ctx.tx, ctx.scope.workspaceId!);

/** The same, for whoever holds a transaction in the business rather than a command's context: the worker's drawer. */
export async function readKit(tx: Ctx['tx'], workspaceId: string): Promise<KitNow> {
  const [w] = await rows<{
    name: string;
    timezone: string;
    industry: string | null;
    settings: Record<string, unknown> | null;
    phone: string | null;
  }>(
    tx,
    sql`select w.name, w.timezone, w.industry, w.settings,
          (select n.e164 from app.phone_numbers n
            where n.workspace_id = w.id and n.status in ('provisioning', 'active')
            order by n.is_default desc, n.created_at desc limit 1) as phone
        from app.workspaces w where w.id = ${workspaceId}`,
  );
  const settings = w?.settings ?? {};
  const look = lookOf(settings);
  const address = businessAddressOf(settings);
  const website = typeof settings.website === 'string' ? settings.website.trim() : '';
  return {
    business: {
      name: w?.name ?? '',
      phone: w?.phone ? formatPhone(w.phone) : null,
      website: website ? website.replace(/^https?:\/\//i, '').replace(/\/$/, '') : null,
      address: address
        ? [address.line1, address.line2, `${address.city}, ${address.state} ${address.postalCode}`]
            .filter(Boolean)
            .join(', ')
        : null,
      license: look.license?.text ?? null,
    },
    logo: look.logo
      ? { path: look.logo.path, width: look.logo.width, height: look.logo.height }
      : null,
    color: look.color ? designColorOf(look.color.hex) : null,
    font: look.font?.name ?? null,
    headingFont: lookKitOf(look).headingFont,
    moreColors: (look.moreColors?.list ?? [])
      .map((c) => designColorOf(c))
      .filter((c): c is string => !!c),
    moreLogos: (look.moreLogos?.list ?? []).map((l) => ({
      path: l.path,
      width: l.width,
      height: l.height,
    })),
    timeZone: w?.timezone ?? 'America/Chicago',
    industry: w?.industry ?? null,
  };
}

/** The part of it a design follows, and is offered: the logo, the color and the fonts, and the more of each. */
export const brandKitOf = (k: KitNow): BrandKit => ({
  color: k.color,
  font: k.font,
  logo: k.logo,
  headingFont: k.headingFont,
  moreColors: k.moreColors,
  moreLogos: k.moreLogos,
});

/** What a ready-made template is filled with for this business. */
export const fillOf = (k: KitNow): StarterFill => ({
  business: k.business,
  kit: brandKitOf(k),
  industry: k.industry,
});
