import type { NextRequest } from 'next/server';
import { bubbleScript } from '@/lib/chat/bubble';
import { loaderScript } from '@/lib/chat/loader';
import { lookupChat } from '@/lib/chat/lookup';
import { publicEnv } from '@/lib/env';
import { formEmbedScript } from '@/lib/forms/embed-script';
import { popupScript } from '@/lib/forms/popup-script';
import { reviewFloatScript } from '@/lib/reviews/float-script';
import { wordpressPluginZip } from '@/lib/reviews/wp-plugin';
import { siteCheckScript } from '@/lib/site-check/script';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A 404 or a paused widget's empty script: a minute in browsers and on the CDN. */
const MINUTE = 'public, max-age=60, s-maxage=60';

function script(body: string, status: number, cache: string): Response {
  return new Response(body, {
    status,
    headers: {
      'content-type': 'application/javascript; charset=utf-8',
      'cache-control': cache,
      'x-content-type-options': 'nosniff',
    },
  });
}

/**
 * GET /embed/v1/<key>.js: the loader a business pastes on its site (lib/chat/loader.ts), kept for 5 minutes by
 * browsers and by the CDN. Vercel's CDN keeps a function's answer only when Cache-Control has s-maxage, and strips
 * it before the browser sees it, so browsers get `public, max-age=300`. An unknown key (or one replaced by "New key")
 * gets a 404, and a paused widget a script that shows nothing (it only loads the texting registration's browser check
 * when the address asks for it), so the button doesn't show; both are kept for a minute. proxy.ts
 * leaves /embed alone: no session work for signed-out visitors, and no cookie to stop the CDN keeping it.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  // A form's box that grows to fit it (lib/forms/embed-script.ts): the same for every form, so kept for a day. A
  // calendar's embed (core's bookingEmbedSnippet) and a layout of reviews (core's reviewWidgetSnippet) load the same
  // script by names of their own.
  if (file === 'form.js' || file === 'book.js' || file === 'reviews.js')
    return script(formEmbedScript(), 200, 'public, max-age=86400, s-maxage=86400');
  // A form or booking page in a pop-up (lib/forms/popup-script.ts): the same for everyone, so kept for a day too.
  if (file === 'popup.js')
    return script(popupScript(), 200, 'public, max-age=86400, s-maxage=86400');
  // A floating badge or a pop-up of reviews in a corner of every page (lib/reviews/float-script.ts): the same for
  // everyone, so kept for a day too.
  if (file === 'reviews-float.js')
    return script(reviewFloatScript(), 200, 'public, max-age=86400, s-maxage=86400');
  // The HandsFreeOS Reviews plugin for WordPress (lib/reviews/wp-plugin.ts), with this app's address in it.
  if (file === 'handsfreeos-reviews.zip')
    return new Response(new Uint8Array(wordpressPluginZip(request.nextUrl.origin)), {
      status: 200,
      headers: {
        'content-type': 'application/zip',
        'content-disposition': 'attachment; filename="handsfreeos-reviews.zip"',
        'cache-control': 'public, max-age=86400, s-maxage=86400',
        'x-content-type-options': 'nosniff',
      },
    });
  // The texting registration's browser check (lib/site-check/script.ts), loaded by the two scripts above only when the
  // address carries a check's code: the same for everyone, so kept for 5 minutes.
  if (file === 'site-check.js')
    return script(
      siteCheckScript({ worker: publicEnv.workerUrl }),
      200,
      'public, max-age=300, s-maxage=300',
    );
  const key = /^(wk_[A-Za-z0-9]{20})\.js$/.exec(file)?.[1];
  // The preview page (/chat-preview) loads the same script for a signed-in manager: never kept by shared caches.
  const asked = request.nextUrl.searchParams.get('preview');
  const preview = asked && UUID.test(asked) ? asked.toLowerCase() : null;
  const found = key ? await lookupChat(key, null) : ({ state: 'missing' } as const);
  if (found.state === 'missing' || found.state === 'refused')
    return script('/* HandsFreeOS: this chat isn’t available. */\n', 404, MINUTE);
  if (found.state === 'unreachable')
    return script('/* HandsFreeOS: the chat couldn’t load this time. */\n', 503, 'no-store');
  // A paused chat shows nothing, but still loads the texting registration's browser check when the address carries
  // its code: a chat hidden until texting is approved is paused through exactly the review the check is for (Full
  // Spectrum's, 2026-11-20).
  if (found.config.paused && !preview)
    return script(
      '/* HandsFreeOS: this chat is paused. */\n' +
        `/hfos-check=/.test(location.hash)&&document.head.append(Object.assign(document.createElement("script"),{src:${JSON.stringify(`${request.nextUrl.origin}/embed/v1/site-check.js`)}}));\n`,
      200,
      MINUTE,
    );
  const { look, business, bubble, face } = found.config;
  const loader = loaderScript({
    app: request.nextUrl.origin,
    key: key!,
    business: business.name,
    label: look.launcherLabel,
    accent: look.accentColor,
    text: look.textColor,
    placement: look.placement,
    position: look.position,
    font: look.font,
    corners: look.corners,
    preview,
  });
  // A chat with a greeting bubble gets its script after the loader's (lib/chat/bubble.ts); others don't carry it.
  return script(
    bubble
      ? loader +
          bubbleScript({
            key: key!,
            text: bubble.text,
            after: bubble.after,
            face: face?.url ?? null,
            placement: look.placement,
            corners: look.corners,
            font: look.font,
            accent: look.accentColor,
          })
      : loader,
    200,
    preview ? 'private, no-store' : 'public, max-age=300, s-maxage=300',
  );
}
