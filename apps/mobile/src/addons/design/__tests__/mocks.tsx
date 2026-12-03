import { blankDoc, type DesignDoc } from '@hfos/core/addons/design/doc';
import type { DesignPageDrawOutput } from '@hfos/core/addons/design/phone';
import type { DesignGetOutput, DesignRow } from '@hfos/core/addons/design/schemas';
import { DESIGN_SIZES, pageSizeOf } from '@hfos/core/addons/design/sizes';
import { newText } from '@hfos/core/addons/design/things';
import * as React from 'react';
import type * as ReactNative from 'react-native';

/**
 * What Design Studio's phone tests draw with: a stand-in Screen (its title and children, without the shell's safe
 * areas and navigation), and a design as the queries answer it. The test file mocks `@/components/shell/screen` with
 * `TestScreen`.
 */
export function TestScreen({
  title,
  children,
  testID,
}: {
  title?: string;
  children?: React.ReactNode;
  testID?: string;
}) {
  const RN = jest.requireActual<typeof ReactNative>('react-native');
  return (
    <RN.View testID={testID}>
      <RN.Text testID="screen-title">{title}</RN.Text>
      {children}
    </RN.View>
  );
}

export const WS = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const NOW = Date.parse('2026-12-02T18:00:00Z');
export const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

const FLYER = DESIGN_SIZES.find((s) => s.key === 'flyer')!;
export const PAGE = pageSizeOf(FLYER);

/** The boxes' ids, as a drawing keeps them. */
export const HEAD = 'boxhead00001';
export const BODY = 'boxbody00001';
export const FOOT = 'boxfoot00001';
export const BACK = 'boxback00001';

/** A flyer's drawing: a heading and a line under it, a locked line at the foot, and a second page with one box. */
export function flyerDoc(): DesignDoc {
  const at = (kind: 'heading' | 'subheading' | 'body', text: string, y: number, boxId: string) => ({
    ...newText(PAGE, kind, { text, font: 'Inter' }),
    id: boxId,
    y,
  });
  const first = blankDoc().pages[0]!;
  return {
    v: 1,
    pages: [
      {
        ...first,
        layers: [
          { ...at('body', 'License 12345', 900, FOOT), locked: true },
          at('body', 'Free estimates', 400, BODY),
          at('heading', 'Spring sale', 80, HEAD),
        ],
      },
      { ...first, id: 'pagetwo00001', layers: [at('subheading', 'Thank you', 80, BACK)] },
    ],
  };
}

/** A design as the Designs screen lists one: a flyer changed an hour ago, with its small picture drawn. */
export function row(n: number, over: Partial<DesignRow> = {}): DesignRow {
  return {
    id: id(n),
    name: `Design ${n}`,
    template: false,
    sizeKey: 'flyer',
    unit: 'in',
    width: 8.5,
    height: 11,
    group: 'print',
    size: 'Flyer · 8.5 × 11 in',
    pages: 1,
    revision: 3,
    previewRevision: 3,
    updatedAt: ago(60),
    editedBy: 'Chris',
    ...over,
  };
}

/** One design whole, as `design.design.get` answers it: the flyer above, two pages. */
export function design(over: Partial<DesignGetOutput> = {}): DesignGetOutput {
  return {
    ...row(1, { name: 'Spring flyer', pages: 2 }),
    doc: flyerDoc(),
    canRemove: true,
    ...over,
    pageSizes: true,
    curvedWords: true,
    graphics: true,
    frames: true,
    charts: true,
    tables: true,
    motion: true,
    sound: true,
    soundFile: null,
    clips: true,
    clipFiles: [],
    threeD: true,
  };
}

/** A page as the worker draws it for a phone. */
export function drawn(over: Partial<DesignPageDrawOutput> = {}): DesignPageDrawOutput {
  return {
    designId: id(1),
    name: 'Spring flyer',
    revision: 3,
    pages: 2,
    page: 1,
    width: 1113,
    height: 1440,
    mimeType: 'image/jpeg',
    data: 'AAAA',
    fileName: 'Spring flyer 1.jpg',
    ...over,
  };
}
