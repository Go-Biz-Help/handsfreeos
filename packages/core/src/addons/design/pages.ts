/**
 * Design Studio's pages in the side menu (docs/designstudio.md): the two pop out beside its row. Templates holds the
 * business's own for now; the ready-made ones join them in part 2.
 *
 * Browser-safe and pure, with no imports: the manifest reads it, and every signed-in page loads the manifest. The
 * rest of its words are in ./words.ts.
 */
export const DESIGN_PAGES = {
  designs: 'Designs',
  templates: 'Templates',
} as const;
