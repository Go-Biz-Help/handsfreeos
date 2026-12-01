/**
 * Design Studio's own table, in its schema `addon_design` (supabase/migrations/20261027039200): the Drizzle mirror
 * its server code reads and writes through. Server-only. test/addons/design-ops.test.ts holds the mirror to the live
 * columns.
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
import type { DesignDoc } from './doc';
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
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

/** Every table the add-on owns, as its manifest names them: the parity test holds each to the database. */
export const DESIGN_TABLES = { designs } as const;
