'use client';
/**
 * Make it an email, in the browser (docs/designstudio.md, "A design as an email"): the design laid out off-screen
 * the way the editor draws it, read into a campaign email's blocks by core (`emailFromDesign`), and each part that
 * can't be words or a button drawn and kept in Your pictures. Both ways in use it: the editor's Make it an email, and
 * Use a design in a campaign's email.
 */
import { filledDoc } from '@hfos/core/addons/design/blanks';
import { fontsIn, type DesignDoc } from '@hfos/core/addons/design/doc';
import {
  EMAIL_FROM_DESIGN_WIDTH,
  EMAIL_SLICE_SCALE,
  emailFromDesign,
  type EmailFromDesign,
} from '@hfos/core/addons/design/email';
import type { PageSize } from '@hfos/core/addons/design/layout';
import { designFileName } from '@hfos/core/addons/design/words';
import type { PictureRef } from '@hfos/core';
import { pictureActions } from '@/lib/picture-actions';
import { fontsReady } from '../editor/fonts';
import { srcOf } from '../editor/src';
import { measureDesign } from '../editor/stage';

/** How long a kept picture may take to be ready in Your pictures. */
const READY_WITHIN_MS = 60_000;

/** Reads a design into an email's blocks, with the parts to draw as pictures still to do. */
export async function readDesign(
  workspaceId: string,
  doc: DesignDoc,
  page: PageSize,
): Promise<{ plan: EmailFromDesign; slice: (box: EmailFromDesign['slices'][number]['box']) => Promise<Blob>; done: () => void }> {
  await fontsReady(fontsIn(doc));
  // A picture can't say a customer's name, so the page is laid out and drawn with each blank saying its default, or
  // nothing. The words that stay words are read from the design itself, blanks and all, for the campaign to fill.
  const measured = await measureDesign(filledDoc(doc, {}).doc, page, srcOf);
  const plan = emailFromDesign({ doc, page, boxes: measured.boxes, workspaceId });
  // Drawn twice as sharp as it shows in the email, for sharp screens.
  const scale = (EMAIL_SLICE_SCALE * EMAIL_FROM_DESIGN_WIDTH) / page.width;
  return { plan, slice: (box) => measured.slice(box, scale), done: measured.destroy };
}

/**
 * Draws each part of the page that becomes a picture and keeps it in Your pictures, waiting until each is ready to
 * show in an email. Answers each slice's picture, by its key.
 */
export async function keepSlices(
  workspaceId: string,
  name: string,
  plan: EmailFromDesign,
  slice: (box: EmailFromDesign['slices'][number]['box']) => Promise<Blob>,
  onStep: (at: number, of: number) => void,
): Promise<Record<string, PictureRef>> {
  const actions = pictureActions(workspaceId);
  const made: Record<string, PictureRef> = {};
  const waiting = new Map<string, string>();
  const base = designFileName(name, 'png').replace(/\.png$/, '');
  for (const [i, s] of plan.slices.entries()) {
    onStep(i + 1, plan.slices.length);
    const blob = await slice(s.box);
    const row = await actions.upload(
      new File([blob], `${base} email ${i + 1}.png`, { type: 'image/png' }),
    );
    if (s.words) await actions.update(row.id, { words: s.words.slice(0, 200) }).catch(() => undefined);
    waiting.set(row.id, s.key);
  }
  const until = Date.now() + READY_WITHIN_MS;
  while (waiting.size) {
    const list = await actions.list();
    for (const p of list) {
      const key = waiting.get(p.id);
      if (!key) continue;
      if (p.status === 'failed') throw new Error('picture failed');
      if (p.status === 'ready' && p.path && p.width && p.height) {
        made[key] = { path: p.path, width: p.width, height: p.height };
        waiting.delete(p.id);
      }
    }
    if (!waiting.size) break;
    if (Date.now() > until) throw new SlowPicture();
    await new Promise((r) => setTimeout(r, 1500));
  }
  return made;
}

/** A kept picture wasn't ready in time. */
export class SlowPicture extends Error {
  constructor() {
    super('picture slow');
  }
}
