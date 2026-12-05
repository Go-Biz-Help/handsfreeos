/**
 * M17: what a business's own domain serves.
 *
 * The rule is small and the cost of getting it wrong is not: one wrong arm and either a customer's link
 * 404s on the name printed on the van, or — much worse — a HandsFreeOS sign-in form is served on somebody
 * else's domain, which is a phishing page we built ourselves.
 */
import { describe, expect, it } from 'vitest';
import { brandedRoute, isPublicPagePath } from '../src/hosting/branded-paths';

const SITE = 'lonestar';

describe('brandedRoute', () => {
  it('serves the booking page at the root, which is the point of the whole feature', () => {
    expect(brandedRoute(SITE, '/')).toEqual({ kind: 'rewrite', path: '/book/lonestar' });
  });

  it('serves a bare name as that business’s form', () => {
    expect(brandedRoute(SITE, '/quote')).toEqual({ kind: 'rewrite', path: '/f/lonestar/quote' });
    expect(brandedRoute(SITE, '/new-ac-install')).toEqual({
      kind: 'rewrite',
      path: '/f/lonestar/new-ac-install',
    });
  });

  it('leaves every link we have already sent exactly as it was sent', () => {
    for (const path of [
      '/book/lonestar',
      '/book/lonestar/tune-up',
      '/f/lonestar/quote',
      '/e/AbCd1234EfGh567890',
      '/i/AbCd1234EfGh567890',
      '/p/AbCd1234EfGh567890',
      '/m/AbCd1234EfGh567890',
      '/w/AbCd1234EfGh567890',
      '/hold/AbCd1234EfGh567890',
      '/v/q3dJ7mWx0Lk2sYb9Hn4uTc8eRf1aZp6v',
      '/chat/pk_live_abc',
      '/embed/v1/pk_live_abc.js',
      // A webinar's link anyone can use.
      '/live/AbCd1234EfGh5678IjKl9012',
      // An add-on's public pages: a listing's page, an open house's sign-in.
      '/a/lonestar/realestate/2207-juniper-trail',
      '/a/lonestar/realestate/2207-juniper-trail/open-house/0b7a3f0e-0000-4000-8000-000000000001',
      // The privacy policy and terms the simple page and the agreement boxes link to.
      '/legal/lonestar/privacy',
      '/legal/lonestar/terms',
      // The business's own review page, and a customer's personal link to it.
      '/r/lonestar',
      '/r/lonestar/AbCd1234EfGh567890',
    ])
      expect(brandedRoute(SITE, path), path).toEqual({ kind: 'serve' });
  });

  it('does not mistake a prefix for a form name', () => {
    // `/book` is a bare name by shape. Read as one it would serve a form called "book" and the business's
    // own booking page would 404 on its own domain.
    expect(brandedRoute(SITE, '/book')).toEqual({ kind: 'serve' });
    expect(brandedRoute(SITE, '/f')).toEqual({ kind: 'serve' });
    expect(brandedRoute(SITE, '/chat')).toEqual({ kind: 'serve' });
  });

  it('never serves the app, sign-in or the admin side on a business’s name', () => {
    for (const path of [
      '/app',
      '/app/w/123/inbox',
      '/sign-in',
      '/sign-up',
      '/auth/callback',
      '/admin',
      '/admin/businesses',
      '/invite/abc',
      '/support-invite/abc',
      '/api/anything',
    ])
      expect(brandedRoute(SITE, path), path).toEqual({ kind: 'elsewhere' });
  });

  it('sends anything it does not recognise away rather than guessing', () => {
    // A route added later appears on our own address first, and on a business's domain only once somebody
    // has decided it should. Silence is the safe default here.
    expect(brandedRoute(SITE, '/quote/thanks')).toEqual({ kind: 'elsewhere' });
    expect(brandedRoute(SITE, '/z/b/c')).toEqual({ kind: 'elsewhere' });
    expect(brandedRoute(SITE, '/-nope')).toEqual({ kind: 'elsewhere' });
    expect(brandedRoute(SITE, '/nope-')).toEqual({ kind: 'elsewhere' });
  });
});

describe('isPublicPagePath', () => {
  it('knows a page a customer opens from one of the team’s own', () => {
    for (const path of [
      '/book/lonestar',
      '/book/lonestar/tune-up',
      '/book/c/abc',
      '/f/lonestar/quote',
      '/i/x',
    ])
      expect(isPublicPagePath(path)).toBe(true);
    for (const path of ['/app/w/x/calendar', '/booking', '/f/', '/', '/login', '/bookkeeping/x'])
      expect(isPublicPagePath(path)).toBe(false);
  });
});
