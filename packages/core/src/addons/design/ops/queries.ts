/**
 * What Design Studio's pages read (docs/designstudio.md): the Designs and Templates lists, one design with its
 * drawing, the small pictures of the ones on screen, and the business's brand kit and details for the editor.
 * Everything is read as the person asking, under row security.
 */
import { rows, sql } from '@hfos/db/client';
import { canAddPictures } from '../../../commands/picture';
import { formatPhone } from '../../../crm/phone';
import { scopeCan } from '../../../kernel/execute';
import { lookOf } from '../../../look/look';
import { businessAddressOf } from '../../../onboarding-setup/address';
import { defineAddonQuery } from '../../server';
import { designColorOf, wordsIn } from '../doc';
import { designAddon } from '../manifest';
import {
  DesignGetOutput,
  DesignInWorkspace,
  DesignKitOutput,
  DesignListInput,
  DesignListOutput,
  DesignPreviewsInput,
  DesignPreviewsOutput,
  DesignRef,
} from '../schemas';
import { DESIGN_SIZES } from '../sizes';
import {
  DESIGN_COLUMNS,
  DESIGN_JOINS,
  designPath,
  inWorkspace,
  loadDesign,
  rowOut,
  type DesignSqlRow,
} from './common';

/** The ready sizes that go on paper (./sizes.ts, `groupOf`), as the database reads a list. */
const PRINT_KEYS = `{${DESIGN_SIZES.filter((s) => s.group === 'print')
  .map((s) => s.key)
  .join(',')}}`;

export const designList = defineAddonQuery(designAddon, {
  name: 'design.design.list',
  description:
    'The business’s designs, or its own templates, the last changed first: each one’s name, size, and when and by whom it was last changed.',
  input: DesignListInput,
  output: DesignListOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_list_designs',
    description:
      'List Design Studio’s designs, or the business’s own templates (show: designs or templates; search words in the name; group: post for screens, print for paper). Each with its id, name, size and when it was last changed. A design opens at a/design/<id>.',
    keywords: ['designs', 'flyers', 'newsletters', 'templates', 'graphics'],
  },
  async handler(ctx, input) {
    const ws = ctx.scope.workspaceId!;
    const search = input.search ? `%${input.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const where = sql`d.workspace_id = ${ws} and r.archived_at is null
      and d.template = ${input.show === 'templates'}
      and (${search}::text is null or r.name ilike ${search})
      and (${input.group ?? null}::text is null
        or (case when d.size_key = any(${PRINT_KEYS}::text[]) then 'print'
                 when d.size_key is null and d.unit = 'in' then 'print' else 'post' end) = ${input.group ?? null})`;
    const list = await rows<DesignSqlRow>(
      ctx.tx,
      sql`select ${DESIGN_COLUMNS} from ${DESIGN_JOINS}
          where ${where}
          order by d.updated_at desc, d.record_id
          limit ${input.limit}`,
    );
    const [n] = await rows<{ total: number }>(
      ctx.tx,
      sql`select count(*)::int as total from ${DESIGN_JOINS} where ${where}`,
    );
    return {
      designs: list.map(rowOut),
      total: n?.total ?? list.length,
      canRemove: scopeCan(ctx.scope, 'records.archive'),
    };
  },
});

export const designGet = defineAddonQuery(designAddon, {
  name: 'design.design.get',
  description:
    'One design or template whole: its name, size, and its drawing (the page, and the words, pictures and shapes on it).',
  input: DesignRef,
  output: DesignGetOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_get_design',
    description:
      'Read one design or template: its name, size, when it was last changed, the words written on it, and the link to open it in the editor.',
    // The model reads what's written on it, not the drawing's coordinates.
    answer: (output, input) => {
      const d = output as DesignGetOutput;
      return {
        id: d.id,
        name: d.name,
        template: d.template,
        size: d.size,
        updatedAt: d.updatedAt,
        editedBy: d.editedBy,
        words: wordsIn(d.doc),
        things: d.doc.pages.reduce((n, p) => n + p.layers.length, 0),
        link: designPath(String((input as { designId?: unknown }).designId ?? d.id)),
      };
    },
  },
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId);
    return { ...rowOut(d), doc: d.doc, canRemove: scopeCan(ctx.scope, 'records.archive') };
  },
});

export const designPreviews = defineAddonQuery(designAddon, {
  name: 'design.design.previews',
  description:
    'The small pictures of the designs on screen, each with the revision it shows. A design the editor hasn’t drawn yet has none.',
  input: DesignPreviewsInput,
  output: DesignPreviewsOutput,
  permission: 'design.use',
  scope: inWorkspace,
  async handler(ctx, input) {
    const list = await rows<{ id: string; revision: number; picture: string }>(
      ctx.tx,
      sql`select d.record_id as id, d.preview_revision as revision, d.preview as picture
          from addon_design.designs d
          where d.workspace_id = ${ctx.scope.workspaceId!} and d.preview is not null
            and d.preview_revision is not null
            and d.record_id = any(${`{${input.designIds.join(',')}}`}::uuid[])`,
    );
    return {
      previews: list.map((p) => ({ designId: p.id, revision: p.revision, picture: p.picture })),
    };
  },
});

export const designKit = defineAddonQuery(designAddon, {
  name: 'design.kit.get',
  description:
    'What the editor offers from the business’s own settings: its name, phone number, website, address and license number, and its brand kit’s logo, color and font.',
  input: DesignInWorkspace,
  output: DesignKitOutput,
  permission: 'design.use',
  scope: inWorkspace,
  async handler(ctx) {
    const ws = ctx.scope.workspaceId!;
    const [w] = await rows<{
      name: string;
      timezone: string;
      settings: Record<string, unknown> | null;
      phone: string | null;
    }>(
      ctx.tx,
      sql`select w.name, w.timezone, w.settings,
            (select n.e164 from app.phone_numbers n
              where n.workspace_id = w.id and n.status in ('provisioning', 'active')
              order by n.is_default desc, n.created_at desc limit 1) as phone
          from app.workspaces w where w.id = ${ws}`,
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
          ? [
              address.line1,
              address.line2,
              `${address.city}, ${address.state} ${address.postalCode}`,
            ]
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
      canChangeKit: canAddPictures(ctx.scope),
      timeZone: w?.timezone ?? 'America/Chicago',
    };
  },
});

export const designQueries = [designList, designGet, designPreviews, designKit];
