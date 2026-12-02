/**
 * Design Studio's answer to Search everything (docs/designstudio.md, "Finding a design"; docs/addon-architecture.md,
 * "Search"): `design.search`, which core runs inside `search.everything` and `search.kind` and nowhere else
 * (`route: false`). One kind, Designs: a design or one of the business's templates by its name, or by the words
 * written on it, which core's own group of records can't read. So core leaves its group of designs out whenever this
 * answered.
 *
 * The words are read out of each drawing as the search runs (one statement, no column of their own): a business
 * holds tens of designs, not thousands. It gets core's probes, never what was typed, and ranks and marks with core's
 * `tierOf`, `marksIn` and `snippetOf`, so its hits sit on core's scale. A removed design only when archived ones are
 * asked for.
 */
import { rows, sql } from '@hfos/db/client';
import { listMovedOn } from '../../../kernel/pagination';
import { AddonSearchInput, AddonSearchOutput, type AddonSearchHit } from '../../../search/addon';
import { tierOf } from '../../../search/rank';
import { marksIn, snippetOf } from '../../../search/snippet';
import { likeAll, startsAll } from '../../../search/server/sql';
import { defineAddonQuery } from '../../server';
import { designAddon } from '../manifest';
import { sizeWords, type DesignUnit } from '../sizes';
import { DESIGN_SEARCH_WORDS as W } from '../words';
import { inWorkspace } from './common';

const KIND = 'designs';

/** How far down the kind's own page reads, as far as core's own kinds' pages read. */
const READ_MOST = 500;

/** Where the kind's own page starts: core hands back our own `nextCursor`, an offset. Anything else starts again. */
function offsetOf(cursor: string | undefined): number {
  if (cursor === undefined) return 0;
  if (!/^\d{1,3}$/.test(cursor) || Number(cursor) >= READ_MOST) throw listMovedOn();
  return Number(cursor);
}

interface Row extends Record<string, unknown> {
  id: string;
  title: string;
  template: boolean;
  size_key: string | null;
  unit: DesignUnit;
  width: number;
  height: number;
  archived_at: Date | string | null;
  at: Date | string;
  /** The words on it, a box to a line: only for one its name didn't find. */
  words: string | null;
  total: number;
}

/** Every box of words on a drawing, a box to a line, however many pages it has. */
const WORDS_ON = sql`(
  select string_agg(t.value, E'\n')
  from jsonb_array_elements_text(
    jsonb_path_query_array(d.doc, '$.pages[*].layers[*] ? (@.kind == "text").text')) t(value))`;

export const designSearch = defineAddonQuery(designAddon, {
  name: 'design.search',
  description:
    'Design Studio’s part of Search everything: designs and templates by name, or by the words written on them. Run only inside a search.',
  input: AddonSearchInput,
  output: AddonSearchOutput,
  permission: 'design.use',
  scope: inWorkspace,
  // Only ever inside search.everything and search.kind, under their rate limit and slot gate.
  route: false,
  handler: async (ctx, input) => {
    const p = input.probes;
    if (input.kinds && !input.kinds.includes(KIND)) return { groups: [] };
    // Every arm needs a word, so a search with none matches nothing rather than every design.
    if (p.tooShort || p.folds.length === 0) return { groups: [] };
    const from = offsetOf(input.cursor);
    const ws = input.workspaceId;
    const me = ctx.actor.type === 'human' ? ctx.actor.userId : null;

    const startsName = startsAll(sql`f.fname`, p.starts);
    const holdsName = likeAll(sql`f.fname`, p.folds);
    const holdsWords = likeAll(sql`f.fwords`, p.folds);
    const live = input.includeArchived ? sql`true` : sql`r.archived_at is null`;
    // Designs are everyone's: Only mine keeps those the person started, as core's records search does.
    const mine = input.onlyMine
      ? me
        ? sql`and r.created_by = ${me}::uuid`
        : sql`and false`
      : sql``;
    const order =
      input.sort === 'name'
        ? sql`x.fname, x.id`
        : input.sort === 'recent'
          ? sql`x.at desc, x.id desc`
          : sql`(x.archived_at is not null), x.tier, x.template, x.at desc, x.fname, x.id`;

    const list = await rows<Row>(
      ctx.tx,
      sql`select y.id, y.title, y.template, y.size_key, y.unit, y.width, y.height, y.archived_at, y.at,
            case when y.tier = 3 then y.words end as words, y.total
          from (
            select x.*, row_number() over (order by ${order}) as n, (count(*) over ())::int as total
            from (
              select r.id, r.name as title, f.fname, d.template, d.size_key, d.unit,
                d.width::float8 as width, d.height::float8 as height, r.archived_at,
                greatest(r.updated_at, d.changed_at) as at, w.words,
                (case when ${startsName} then 1 when ${holdsName} then 2 else 3 end) as tier
              from addon_design.designs d
              join app.custom_records r on r.id = d.record_id
              cross join lateral (select ${WORDS_ON} as words offset 0) w
              cross join lateral (
                select private.search_fold(r.name) as fname,
                  private.search_fold(coalesce(w.words, '')) as fwords
                offset 0) f
              where d.workspace_id = ${ws} and r.purged_at is null
                and (${startsName} or ${holdsName} or ${holdsWords})
                and ${live} ${mine}
            ) x
          ) y
          where y.n > ${from}::int and y.n <= ${from + input.perKind + 1}::int
          order by y.n`,
    );
    if (!list.length) return { groups: [] };

    /** The box of words that found it: the first the search marks something in, else the start of them all. */
    const found = (words: string): AddonSearchHit['why'] => {
      const boxes = words.split('\n').map((b) => b.trim().replace(/\s+/g, ' '));
      const box = boxes.find((b) => marksIn(b, p).length > 0) ?? boxes.join(' ');
      return { label: W.onIt, snippet: snippetOf(box, p) };
    };

    const total = list[0]!.total;
    const next = from + input.perKind;
    return {
      groups: [
        {
          kind: KIND,
          total,
          capped: false,
          // Only the kind's own page carries on, from where this page stopped.
          nextCursor: input.sort && next < Math.min(total, READ_MOST) ? String(next) : null,
          items: list.map((r): AddonSearchHit => {
            const size = sizeWords({
              sizeKey: r.size_key,
              unit: r.unit,
              width: r.width,
              height: r.height,
            });
            return {
              id: r.id,
              title: r.title.slice(0, 200),
              subtitle: (r.template ? `${W.template} · ${size}` : size).slice(0, 300),
              badges: r.archived_at ? ['archived'] : [],
              why: r.words ? found(r.words) : { label: null, snippet: null },
              exact: false,
              tier: tierOf(r.title, p) ?? 3,
              at: new Date(r.at).toISOString(),
              // The editor, where it opens whichever it is.
              href: `/a/design/${r.id}`,
              recordId: r.id,
            };
          }),
        },
      ],
    };
  },
});

/** Its queries for Search everything. */
export const designSearchQueries = [designSearch];
