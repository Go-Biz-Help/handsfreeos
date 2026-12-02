/**
 * Drawing a design's small picture outside the editor (docs/designstudio.md, "Small pictures"): for a ready-made
 * template on Templates, and for a design on Designs that has none (one just caught up with the brand kit, say). The
 * drawing code works only in a browser and is big, so it's fetched the first time a picture is asked for. Pictures are
 * drawn one after another, so a page of them never freezes the screen.
 */
import {
  DESIGN_LIMITS,
  fontsIn,
  PREVIEW_SIDE,
  type DesignDoc,
} from '@hfos/core/addons/design/doc';
import { pageSizeOn } from '@hfos/core/addons/design/sizes';

const dataUrlOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'));
    reader.readAsDataURL(blob);
  });

async function draw(doc: DesignDoc, page: { width: number; height: number }): Promise<string> {
  const [{ drawFile }, { fontsReady }, { srcOf }] = await Promise.all([
    import('./editor/stage'),
    import('./editor/fonts'),
    import('./editor/src'),
  ]);
  await fontsReady(fontsIn(doc));
  // Its first page, which may be a size of its own.
  const first = pageSizeOn(doc.pages[0], page);
  const scale = PREVIEW_SIDE / Math.max(first.width, first.height);
  let picture = '';
  // As sharp as fits in what a small picture may weigh.
  for (const quality of [0.82, 0.6, 0.4]) {
    const file = await drawFile(doc, page, srcOf, { scale, type: 'image/jpeg', quality });
    picture = await dataUrlOf(file.blob);
    if (picture.length <= DESIGN_LIMITS.previewChars) break;
  }
  if (!picture || picture.length > DESIGN_LIMITS.previewChars) throw new Error('too big to keep');
  return picture;
}

let line: Promise<unknown> = Promise.resolve();

/**
 * A drawing's small picture, as a JPEG the page can show as it is. Waits its turn behind the ones asked for first.
 * `page` is the design's page: a first page that says a size of its own is drawn at that size.
 */
export function drawSmall(
  doc: DesignDoc,
  page: { width: number; height: number },
): Promise<string> {
  const mine = line.then(
    () => draw(doc, page),
    () => draw(doc, page),
  );
  line = mine.catch(() => undefined);
  return mine;
}
