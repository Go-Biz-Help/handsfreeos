'use client';
/**
 * Small pictures of words for the editor's tiles (docs/designstudio.md, "Word effects" and "Ready-made looks for
 * words"): each effect on the words that are picked, and each ready-made look. Drawn by the page's own drawing code
 * (./stage.ts), once their fonts are here, so a tile never shows an effect another way than the page does.
 */
import type { TextLayer } from '@hfos/core/addons/design/doc';
import { useEffect, useRef, useState } from 'react';
import { fontsReady } from './fonts';
import { wordsShots } from './stage';

/**
 * A picture of each box of words, in the order given, on a tile `width` by `height`. Empty until they're drawn.
 * Drawn again when `key` changes: say in it everything about the words that shows.
 */
export function useWordsShots(
  layers: readonly TextLayer[],
  key: string,
  width: number,
  height: number,
  paper?: string,
): readonly string[] {
  const [shots, setShots] = useState<readonly string[]>([]);
  const now = useRef(layers);
  now.current = layers;
  useEffect(() => {
    let on = true;
    const of = now.current;
    void fontsReady(of.map((l) => ({ font: l.font, weight: l.weight, italic: l.italic }))).then(
      () => {
        if (on) setShots(wordsShots(of, { width, height }, paper));
      },
    );
    return () => {
      on = false;
    };
  }, [key, width, height, paper]);
  return shots;
}
