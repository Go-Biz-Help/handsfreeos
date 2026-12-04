/**
 * GET /embed/v1/reviews-float.js: the one line a business pastes once for a floating badge or a pop-up of reviews
 * (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md "Embedding extras"; core's reviewWidgetSnippet). It puts the layout's
 * page (/r/<site>/w/<id>?embed=1&float=1) in a frame fixed to a corner of every page, and keeps that frame just the
 * size of what shows: the badge or the card, or the open reviews. The rest of the site stays clickable around it.
 *
 * The layout's page says how big it is, which corner it sits in, and when the visitor closed a pop-up
 * (components/reviews/review-widget-view.tsx); this only believes it from the window and the address of its own frame.
 * A closed pop-up stays closed for the rest of the visit (sessionStorage). Plain ES5, no dependencies, safe to paste
 * twice. The frame starts a pixel big and see-through, never hidden, so browsers keep drawing it until it says its size.
 */
export const REVIEW_FLOAT_MESSAGE = 'hfos:reviews-float';

export const reviewFloatScript =
  (): string => `/* HandsFreeOS reviews: a floating badge or pop-up in a corner of the page. */
(function () {
  var me = document.currentScript;
  if (!me) return;
  var url;
  try { url = new URL(me.getAttribute('data-src') || '', location.href); } catch (err) { return; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  var seen = window.__hfosReviewsFloat || (window.__hfosReviewsFloat = {});
  if (seen[url.pathname]) return;
  seen[url.pathname] = true;
  var key = 'hfos-reviews-closed:' + url.pathname;
  try { if (window.sessionStorage.getItem(key)) return; } catch (err) {}
  url.searchParams.set('embed', '1');
  url.searchParams.set('float', '1');
  var f = document.createElement('iframe');
  f.src = url.href;
  f.title = me.getAttribute('data-title') || 'Reviews';
  f.setAttribute('allowtransparency', 'true');
  f.style.cssText = 'position:fixed;bottom:12px;right:12px;left:auto;top:auto;width:1px;height:1px;' +
    'max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);border:0;margin:0;padding:0;opacity:0;' +
    'background:transparent;color-scheme:light;z-index:2147483000;';
  window.addEventListener('message', function (e) {
    if (e.source !== f.contentWindow || e.origin !== url.origin) return;
    var d = e.data;
    if (!d || d.type !== '${REVIEW_FLOAT_MESSAGE}') return;
    if (d.closed) {
      try { window.sessionStorage.setItem(key, '1'); } catch (err) {}
      if (f.parentNode) f.parentNode.removeChild(f);
      return;
    }
    var w = Math.max(1, Math.min(Math.ceil(Number(d.width) || 0), 640));
    var h = Math.max(1, Math.min(Math.ceil(Number(d.height) || 0), 900));
    f.style.width = w + 'px';
    f.style.height = h + 'px';
    f.style.opacity = w > 1 && h > 1 ? '1' : '0';
    if (d.corner === 'left') { f.style.left = '12px'; f.style.right = 'auto'; }
    else { f.style.right = '12px'; f.style.left = 'auto'; }
  });
  function add() { document.body.appendChild(f); }
  if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
})();
`;
