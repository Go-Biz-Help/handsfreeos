/**
 * Design Studio's own tables, in its schema `addon_design` (supabase/migrations/20261027039200, 20261027039400 and
 * 20261027039500): the Drizzle mirror its server code reads and writes through. Server-only.
 * test/addons/design-ops.test.ts holds the mirror to the live columns.
 */
import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgSchema,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { customRecords, users, workspaces } from '@hfos/db/schema';
import type { AiPictureKind, AiPictureShape, AiPictureState } from './aipictures';
import type { DesignDoc, DesignVersionWhy } from './doc';
import type { DesignUnit } from './sizes';

export const addonDesign = pgSchema('addon_design');

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const userRef = (name: string) => uuid(name).references(() => users.id, { onDelete: 'set null' });

/**
 * A design: the rest of what the add-on keeps about one record of its `design_design` kind. Its name is the
 * record's. Its drawing is `doc`; `revision` goes up with every save, so two windows can't overwrite each other.
 */
export const designs = addonDesign.table('designs', {
  recordId: uuid('record_id')
    .primaryKey()
    .references(() => customRecords.id, { onDelete: 'cascade' }),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  /** One of the business's own templates: on Templates, not Designs, and what a new design can start from. */
  template: boolean('template').notNull().default(false),
  /** The ready size it was started in (./sizes.ts); null for a size typed in. */
  sizeKey: text('size_key'),
  unit: text('unit').notNull().$type<DesignUnit>(),
  width: numeric('width', { precision: 8, scale: 2, mode: 'number' }).notNull(),
  height: numeric('height', { precision: 8, scale: 2, mode: 'number' }).notNull(),
  doc: jsonb('doc').notNull().$type<DesignDoc>(),
  revision: integer('revision').notNull().default(1),
  /** Its small picture for the Designs page, as a JPEG the browser can show as it is; null until the editor made one. */
  preview: text('preview'),
  /** The revision that picture shows. */
  previewRevision: integer('preview_revision'),
  createdBy: userRef('created_by'),
  editedBy: userRef('edited_by'),
  createdAt: ts('created_at').notNull().defaultNow(),
  /** Stamped by the table's own trigger on every write, the brand kit's catch-up too. Nothing shows it. */
  updatedAt: ts('updated_at').notNull().defaultNow(),
  /** When a person last changed it: what Designs sorts by and says. The commands set it themselves. */
  changedAt: ts('changed_at').notNull().defaultNow(),
});

/**
 * A design's drawing as it was: kept as a sitting ends, and just before an earlier version is brought back. The
 * newest `DESIGN_LIMITS.versions` of a design are kept.
 */
export const designVersions = addonDesign.table('design_versions', {
  id: uuid('id').primaryKey().defaultRandom(),
  recordId: uuid('record_id')
    .notNull()
    .references(() => designs.recordId, { onDelete: 'cascade' }),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  /** The design's revision this drawing was. */
  revision: integer('revision').notNull(),
  doc: jsonb('doc').notNull().$type<DesignDoc>(),
  why: text('why').notNull().$type<DesignVersionWhy>(),
  /** Who had changed it last, and when. */
  savedBy: userRef('saved_by'),
  savedAt: ts('saved_at').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
});

/**
 * What a person asked the AI for (./aipictures.ts): a picture made from a few words, or one with its background taken
 * away. Its id is the id the picture has in Your pictures. The worker says how it ended.
 */
export const pictureAsks = addonDesign.table('picture_asks', {
  id: uuid('id').primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull().$type<AiPictureKind>(),
  /** make: what the picture should show. cutout: the name of the picture it's cut from. */
  ask: text('ask').notNull(),
  shape: text('shape').$type<AiPictureShape>(),
  /** cutout: where the picture it's cut from is kept. */
  sourcePath: text('source_path'),
  /** What the picture is called in Your pictures. */
  name: text('name').notNull(),
  status: text('status').notNull().default('waiting').$type<AiPictureState>(),
  /** Why it couldn't be made, in words for the person. */
  problem: text('problem'),
  width: integer('width'),
  height: integer('height'),
  askedBy: userRef('asked_by'),
  askedAt: ts('asked_at').notNull().defaultNow(),
  doneAt: ts('done_at'),
});

/** Every table the add-on owns, as its manifest names them: the parity test holds each to the database. */
export const DESIGN_TABLES = {
  designs,
  design_versions: designVersions,
  picture_asks: pictureAsks,
} as const;
