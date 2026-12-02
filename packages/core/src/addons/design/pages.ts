/**
 * Design Studio's pages in the side menu (docs/designstudio.md): the two pop out beside its row. Templates holds the
 * ready-made ones, and under Your templates the business's own.
 *
 * Browser-safe and pure, with no imports: the manifest reads it, and every signed-in page loads the manifest. The
 * rest of its words are in ./words.ts.
 */
export const DESIGN_PAGES = {
  designs: 'Designs',
  templates: 'Templates',
} as const;
