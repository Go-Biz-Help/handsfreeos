/**
 * Getting a design's fonts into the browser before its words are drawn (docs/designstudio.md, "Fonts"): each is asked
 * of Google once, and its words are drawn again when it arrives, since the drawing engine measures them in a stand-in
 * until then.
 */
import { designFontHref, type TextWeight } from '@hfos/core/addons/design/doc';

const asked = new Map<string, Promise<void>>();

/** Asks Google for a font's faces, once. Settles when the browser knows them (or couldn't reach them). */
function askFont(font: string): Promise<void> {
  let wait = asked.get(font);
  if (!wait) {
    wait = new Promise<void>((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = designFontHref(font);
      link.onload = () => resolve();
      link.onerror = () => resolve();
      document.head.appendChild(link);
    });
    asked.set(font, wait);
  }
  return wait;
}

/** Settles once every font and weight given is ready to draw with. One that never arrives is drawn in a stand-in. */
export async function fontsReady(
  fonts: readonly { font: string; weight: TextWeight; italic: boolean }[],
): Promise<void> {
  await Promise.all(
    fonts.map(async (f) => {
      await askFont(f.font);
      try {
        await document.fonts.load(`${f.italic ? 'italic ' : ''}${f.weight} 24px "${f.font}"`);
      } catch {
        // Drawn in a stand-in.
      }
    }),
  );
}
