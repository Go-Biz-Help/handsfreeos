/**
 * A stand-in business website for the website chat specs, for a calendar's embed (booking-embed.spec.ts), for a
 * form's or calendar's pop-up (booking-pictures-popup.spec.ts), and for a floating badge or pop-up of reviews
 * (reviews.spec.ts):
 * `node e2e/fixtures/chat-site.mjs <port>`. Playwright serves one on 127.0.0.1:4191 (a site the widget or calendar
 * allows) and one on 127.0.0.1:4192 (a site it doesn't). They're on 127.0.0.1, a different site from the app's
 * localhost, so the chat window and the calendar run as a third party, as on a real site.
 *
 * Every page pastes the snippet it's given (?snippet=) before </body>, as a business would. Only our own snippets'
 * shapes are accepted, and the page writes the snippet out again from its checked parts, escaped, so a link can't make
 * the page run anything else. Any path works (/services/ac-tune-up), and the page is long enough to scroll.
 */
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? process.env.PORT ?? 4191);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error(`Invalid port: ${process.argv[2] ?? process.env.PORT}`);

const APP = 'http://localhost:3000';
/** The website chat's snippet: its key, and any query after it. */
const CHAT_SNIPPET =
  /^<script async src="http:\/\/localhost:3000\/embed\/v1\/wk_([A-Za-z0-9]{20})\.js(\?[^"<>]*)?"><\/script>$/;
/** A calendar's embed (its Booking link → Embed): the booking page in a frame, and the line that fits the frame to it. */
const BOOKING_SNIPPET =
  /^<iframe src="http:\/\/localhost:3000\/book\/([a-z0-9-]+)\/([a-z0-9-]+)\?embed=1" title="([^"<>]*)" width="100%" height="(\d+)" style="border:0" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"><\/iframe>\n<script src="http:\/\/localhost:3000\/embed\/v1\/book\.js" async><\/script>$/;

/** A form's or calendar's pop-up (design tools, part 3; core's look/popup.ts): the button and the script line. */
const POPUP_PAGE = String.raw`http:\/\/localhost:3000\/(book|f)\/([a-z0-9-]+)\/([a-z0-9-]+)\?embed=1`;
const POPUP_BUTTON = new RegExp(
  String.raw`^<button type="button" data-hfos-popup="${POPUP_PAGE}" data-hfos-title="([^"<>&]*)" style="([a-z0-9#:;. -]*)">([^<>&]*)<\/button>\n<script src="http:\/\/localhost:3000\/embed\/v1\/popup\.js" async><\/script>$`,
);
const POPUP_SCRIPT = new RegExp(
  String.raw`^<script src="http:\/\/localhost:3000\/embed\/v1\/popup\.js" data-hfos-popup="${POPUP_PAGE}" data-hfos-title="([^"<>&]*)" data-hfos-open="(after|leave)"(?: data-hfos-seconds="(\d{1,3})")? async><\/script>$`,
);

/** A floating badge or pop-up of reviews (core's reviewWidgetSnippet): one line, with the layout's page. */
const REVIEWS_FLOAT = new RegExp(
  String.raw`^<script src="http:\/\/localhost:3000\/embed\/v1\/reviews-float\.js" data-src="http:\/\/localhost:3000\/r\/([a-z0-9-]+)\/w\/([0-9a-f-]{36})\?embed=1" data-title="([^"<>&]*)" async><\/script>$`,
);

/** A value inside an attribute: the browser reads the entities back, so links and names come out as they went in. */
const attr = (v) =>
  v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Our own snippet written out again from its parts, or nothing for anything else. */
function pasted(snippet) {
  const chat = CHAT_SNIPPET.exec(snippet);
  if (chat)
    return `<script async src="${APP}/embed/v1/wk_${attr(chat[1])}.js${attr(chat[2] ?? '')}"></script>`;
  const booking = BOOKING_SNIPPET.exec(snippet);
  if (booking)
    return `<iframe src="${APP}/book/${attr(booking[1])}/${attr(booking[2])}?embed=1" title="${attr(booking[3])}" width="100%" height="${Number(booking[4])}" style="border:0" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>\n<script src="${APP}/embed/v1/book.js" async></script>`;
  const button = POPUP_BUTTON.exec(snippet);
  if (button) {
    const [, kind, site, slug, title, style, words] = button;
    return `<button type="button" data-hfos-popup="${APP}/${kind}/${attr(site)}/${attr(slug)}?embed=1" data-hfos-title="${attr(title)}" style="${attr(style)}">${attr(words)}</button>\n<script src="${APP}/embed/v1/popup.js" async></script>`;
  }
  const reviews = REVIEWS_FLOAT.exec(snippet);
  if (reviews) {
    const [, site, widget, title] = reviews;
    return `<script src="${APP}/embed/v1/reviews-float.js" data-src="${APP}/r/${attr(site)}/w/${attr(widget)}?embed=1" data-title="${attr(title)}" async></script>`;
  }
  const script = POPUP_SCRIPT.exec(snippet);
  if (script) {
    const [, kind, site, slug, title, opens, seconds] = script;
    const wait = seconds ? ` data-hfos-seconds="${Number(seconds)}"` : '';
    return `<script src="${APP}/embed/v1/popup.js" data-hfos-popup="${APP}/${kind}/${attr(site)}/${attr(slug)}?embed=1" data-hfos-title="${attr(title)}" data-hfos-open="${opens}"${wait} async></script>`;
  }
  return '';
}

const section = (title, text) => `<section><h2>${title}</h2><p>${text}</p></section>`;

const page = (snippet) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lone Star HVAC &amp; Roofing</title>
<style>
body{margin:0;font:16px/1.5 system-ui,sans-serif;color:#1d232c;background:#fff}
header{display:flex;flex-wrap:wrap;gap:20px;align-items:center;padding:18px 24px;border-bottom:1px solid #eceef2}
header a{color:inherit}
nav{display:flex;gap:16px}
.hero{padding:48px 24px;background:#b42318;color:#fff}
main{padding:24px;max-width:760px}
section{padding:16px 0;border-bottom:1px solid #eceef2}
</style>
</head>
<body>
<header><a href="/">Lone Star HVAC &amp; Roofing</a><nav><a href="/services/ac-tune-up">Services</a><a href="/about">About</a><a href="/contact">Contact</a></nav></header>
<div class="hero"><h1>Keep your AC running all summer</h1><p>A full tune-up in about an hour. From $89.</p></div>
<main>
${section('What’s included', 'Coils, refrigerant, electrical parts, thermostat, filter and drain line, checked and cleaned.')}
${section('Maintenance plan', 'Two tune-ups a year, priority visits and 15% off repairs.')}
${section('Where we work', 'Houston, Katy, Sugar Land, Pearland, The Woodlands, Cypress and Spring.')}
${section('Roofing', 'Inspections, repairs and full replacements, with a written estimate first.')}
${section('Financing', 'Spread the cost of a new system over 12 to 60 months.')}
${section('Reviews', 'Rated 4.9 by more than 800 Houston homeowners.')}
${section('About us', 'Family owned since 1998. Licensed and insured.')}
${section('Contact', 'Call (713) 555-0100, or use the chat button.')}
</main>
${snippet}
</body>
</html>
`;

createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('ok');
    return;
  }
  const snippet = url.searchParams.get('snippet') ?? '';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(page(pasted(snippet)));
}).listen(port, '127.0.0.1', () => {
  console.log(`Chat test site at http://127.0.0.1:${port}`);
});
