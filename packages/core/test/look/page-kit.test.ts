/**
 * The customer's pages in the brand kit (design tools, part 7; docs/forms.md, "The customer's pages"): the kit's font
 * and corners as the page draws them, and whether the footer has anything to say. No database.
 */
import { describe, expect, it } from 'vitest';
import { fontsHref, FORM_DEFAULT_FONT, headingStackOf } from '../../src/look/fonts';
import {
  footerHasAny,
  pageKitOf,
  websiteShown,
  type CustomerFooter,
} from '../../src/look/page-kit';

const EMPTY: CustomerFooter = {
  license: null,
  address: [],
  phone: null,
  website: null,
  socials: [],
};

describe('the kit on a customer’s page', () => {
  it('changes nothing for a kit with no font or corners, or HandsFreeOS’s own', () => {
    expect(pageKitOf(null)).toEqual({ vars: {}, fontHref: null });
    expect(pageKitOf({ font: null, corners: null })).toEqual({ vars: {}, fontHref: null });
    expect(pageKitOf({ font: FORM_DEFAULT_FONT, corners: 'slight' })).toEqual({
      vars: {},
      fontHref: null,
    });
  });

  it('sets the radius tokens for square or round corners', () => {
    expect(pageKitOf({ corners: 'square' }).vars).toEqual({
      '--radius-control': '0px',
      '--radius-menu': '0px',
      '--radius-card': '0px',
    });
    expect(pageKitOf({ corners: 'round' }).vars['--radius-control']).toBe('22px');
  });

  it('draws in the kit’s font, with where the browser gets it', () => {
    const kit = pageKitOf({ font: 'Playfair Display' });
    expect(kit.vars['--kit-font']).toMatch(/^'Playfair Display', Georgia/);
    expect(kit.fontHref).toMatch(
      /^https:\/\/fonts\.googleapis\.com\/css2\?family=Playfair\+Display.*&display=swap$/,
    );
    // A font Match my website found, not one of ours: asked for with no weights.
    expect(pageKitOf({ font: 'Some Sans' }).fontHref).toBe(
      'https://fonts.googleapis.com/css2?family=Some+Sans&display=swap',
    );
  });
});

describe('the kit’s heading font on a customer’s page (the bigger kit)', () => {
  it('is set beside the font, and both come from Google in one go', () => {
    const kit = pageKitOf({ font: 'Inter', headingFont: 'Playfair Display' });
    expect(kit.vars['--kit-font']).toMatch(/^'Inter', system-ui/);
    expect(kit.vars['--kit-heading-font']).toMatch(/^'Playfair Display', Georgia/);
    expect(kit.fontHref).toBe(
      'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:wght@400;500;600;700&display=swap',
    );
    // A heading font alone: the page stays in HandsFreeOS's own, and its headings change.
    const alone = pageKitOf({ headingFont: 'Oswald' });
    expect(alone.vars['--kit-font']).toBeUndefined();
    expect(alone.vars['--kit-heading-font']).toMatch(/^'Oswald'/);
    expect(alone.fontHref).toMatch(/css2\?family=Oswald:wght@[0-9;]+&display=swap$/);
  });

  it('says nothing when it’s the font the page is already in', () => {
    expect(pageKitOf({ font: 'Inter', headingFont: 'Inter' }).vars['--kit-heading-font']).toBe(
      undefined,
    );
    expect(pageKitOf({ headingFont: FORM_DEFAULT_FONT })).toEqual({ vars: {}, fontHref: null });
    expect(headingStackOf(null, 'Inter')).toBeNull();
    // HandsFreeOS's own for headings, on a page in another font: the app's own font, which every page has.
    expect(headingStackOf(FORM_DEFAULT_FONT, 'Inter')).toMatch(
      /^var\(--font-sans, 'Hanken Grotesk'/,
    );
    expect(pageKitOf({ font: 'Inter', headingFont: FORM_DEFAULT_FONT }).fontHref).toBe(
      'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
    );
  });

  it('asks Google for each font once, and for nothing when there’s none', () => {
    expect(fontsHref([null, undefined, FORM_DEFAULT_FONT])).toBeNull();
    expect(fontsHref(['Lato', 'lato', null])).toBe(
      'https://fonts.googleapis.com/css2?family=Lato:wght@400;700&display=swap',
    );
  });
});

describe('the footer', () => {
  it('is drawn only when it has something to say', () => {
    expect(footerHasAny(null)).toBe(false);
    expect(footerHasAny(EMPTY)).toBe(false);
    expect(footerHasAny({ ...EMPTY, license: 'Lic. 1' })).toBe(true);
    expect(footerHasAny({ ...EMPTY, address: ['1 Main St'] })).toBe(true);
    expect(footerHasAny({ ...EMPTY, phone: '(512) 555-0134' })).toBe(true);
    expect(footerHasAny({ ...EMPTY, website: 'https://acme.com' })).toBe(true);
    expect(
      footerHasAny({ ...EMPTY, socials: [{ kind: 'facebook', url: 'https://facebook.com/a' }] }),
    ).toBe(true);
  });

  it('shows a website without its https://, www. or last slash', () => {
    expect(websiteShown('https://www.acmeplumbing.com/')).toBe('acmeplumbing.com');
    expect(websiteShown('http://acme.com/services')).toBe('acme.com/services');
  });
});
