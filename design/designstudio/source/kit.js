/* Design Studio boards: shared pieces. Names, numbers and designs are made up. */
const I = (name, size = 18, sw = 1.5, extra = '') =>
  `<i data-lucide="${name}" width="${size}" height="${size}" stroke-width="${sw}" ${extra}></i>`;

const BIZ = {
  name: 'Bayou Plumbing Co.',
  phone: '(713) 555-0142',
  site: 'bayouplumbing.example',
  address: '4418 Bellaire Blvd, Houston',
  license: 'TX Master Plumber Lic. M-40218',
};

/* ---------- The app's side menu ---------- */
function sidebar(active, opts = {}) {
  const rows = [
    ['house', 'Home'], ['inbox', 'Inbox'], ['users', 'Contacts'], ['square-kanban', 'Pipeline'],
    ['calendar-days', 'Calendar'], ['circle-dollar-sign', 'Money'], ['megaphone', 'Campaigns'],
    ['clipboard-list', 'Forms'], ['star', 'Reviews'], ['sparkles', 'AI teammate'],
  ];
  const row = ([ic, label, chev]) =>
    `<a class="${active === label ? 'on' : ''}" ${label === 'Design Studio' ? 'id="ds-row"' : ''}>${I(ic)}<span>${label}</span>${chev ? `<span class="chev">${I('chevron-right', 15)}</span>` : ''}</a>`;
  return `<aside class="side">
    <div class="brandrow"><img src="assets/handsfreeos-icon.png" alt=""><b>HandsFree<span>OS</span></b><span class="bell">${I('bell', 17)}</span></div>
    <div class="ws"><span class="av">BC</span><span class="t"><b>Bayou Plumbing Co.</b><i>Bayou Plumbing Co.</i></span>${I('chevrons-up-down', 15)}</div>
    <div class="sbox search">${I('search', 15)}<span>Search everything</span><span class="kbd">Ctrl K</span></div>
    <div class="sbox ask"><img src="assets/handsfreeos-icon.png" alt=""><span>Ask HandsFreeOS</span><span class="kbd">Ctrl J</span></div>
    <nav class="nav">${rows.map(row).join('')}${row(['layers', 'More', true])}${opts.ds === false ? '' : row(['palette', 'Design Studio', true])}</nav>
    <div class="grow"></div>
    <nav class="nav">${[['blocks', 'Add-ons'], ['lightbulb', 'Ideas'], ['life-buoy', 'Get help']].map(row).join('')}</nav>
    <div class="userrow"><span class="av">SR</span><span><b>Sam Reyes</b><i>Owner</i></span>${I('log-out', 16)}</div>
  </aside>`;
}

/* ---------- The made-up business's logo ---------- */
const logo = (px, white = false, sub = '') =>
  `<span class="lg ${white ? 'w' : ''}" style="font-size:${px}px"><span class="mk">${I('droplet', 24, 2.4)}</span><span>${BIZ.name}${sub ? `<small>${sub}</small>` : ''}</span></span>`;

const tick = (text, size = 27) =>
  `<div style="display:flex;align-items:center;gap:${size * 0.6}px"><span style="width:${size * 1.45}px;height:${size * 1.45}px;border-radius:50%;background:var(--brand-soft);color:var(--brand);display:inline-flex;align-items:center;justify-content:center;flex:none">${I('check', size * 0.8, 3)}</span><span>${text}</span></div>`;

const artBox = (w, h, inner, bg = '#fff') =>
  `<div class="art" data-w="${w}" data-h="${h}" style="width:${w}px;height:${h}px;background:${bg}">${inner}</div>`;

/* ---------- The designs ---------- */
const ART = {
  flyer: () => artBox(816, 1056, `
    <div style="position:absolute;inset:0 0 auto 0;height:560px;background:var(--brand)"></div>
    <div style="position:absolute;right:-130px;top:-130px;width:470px;height:470px;border-radius:50%;background:rgba(255,255,255,.10)"></div>
    <div style="position:absolute;left:64px;top:56px">${logo(22, true)}</div>
    <div style="position:absolute;left:64px;top:168px;color:#fff;font-size:20px;font-weight:600;letter-spacing:.16em;opacity:.85">SPRING SPECIAL</div>
    <div data-el="headline" style="position:absolute;left:64px;top:206px;width:470px;color:#fff;font-size:80px;font-weight:800;letter-spacing:-.025em;line-height:1">Clogged drain? Gone today.</div>
    <div style="position:absolute;right:56px;top:404px;width:240px;height:240px;border-radius:50%;background:#fff;box-shadow:0 14px 34px rgba(20,33,61,.20);display:flex;flex-direction:column;align-items:center;justify-content:center;transform:rotate(-8deg)">
      <div style="font-size:16px;font-weight:600;letter-spacing:.1em">DRAIN CLEANING</div>
      <div style="font-size:98px;font-weight:800;color:var(--brand);letter-spacing:-.03em;line-height:1.02">$89</div>
      <div style="font-size:16px;font-weight:500;opacity:.7">through May 31</div>
    </div>
    <div style="position:absolute;left:64px;top:622px;display:flex;flex-direction:column;gap:24px;font-size:27px;font-weight:500">
      ${tick('Same-day visits, 7 days a week')}${tick('A price before we start')}${tick('Licensed and insured')}
    </div>
    <div style="position:absolute;left:0;right:0;bottom:0;height:190px;background:var(--brand-ink);color:#fff;text-align:center">
      <div style="font-size:17px;letter-spacing:.16em;font-weight:500;opacity:.75;margin-top:28px">CALL OR TEXT</div>
      <div><span data-el="phone" style="display:inline-block;font-size:64px;font-weight:800;letter-spacing:-.01em;line-height:1.12;padding:0 6px">${BIZ.phone}</span></div>
      <div style="font-size:16.5px;opacity:.75;margin-top:6px">${BIZ.site} · ${BIZ.license}</div>
    </div>`),

  flyerLight: () => artBox(816, 1056, `
    <div style="position:absolute;inset:0 0 auto 0;height:16px;background:var(--brand)"></div>
    <div style="position:absolute;left:64px;top:64px">${logo(22)}</div>
    <div style="position:absolute;left:64px;top:178px;color:var(--brand);font-size:20px;font-weight:600;letter-spacing:.16em">NEW WATER HEATER</div>
    <div style="position:absolute;left:64px;top:216px;width:640px;font-size:78px;font-weight:800;letter-spacing:-.025em;line-height:1.02">Hot water again by this weekend.</div>
    <div style="position:absolute;left:64px;top:560px;display:inline-flex;align-items:baseline;gap:14px;background:var(--brand);color:#fff;border-radius:18px;padding:16px 28px"><span style="font-size:22px;font-weight:500">Installed from</span><span style="font-size:56px;font-weight:800;letter-spacing:-.02em">$1,290</span></div>
    <div style="position:absolute;left:64px;top:700px;display:flex;flex-direction:column;gap:22px;font-size:26px;font-weight:500">
      ${tick('Old tank hauled away', 26)}${tick('6-year tank warranty', 26)}${tick('Pay by card or invoice', 26)}
    </div>
    <div style="position:absolute;left:0;right:0;bottom:0;height:120px;background:var(--brand-soft);display:flex;align-items:center;justify-content:space-between;padding:0 64px">
      <div style="font-size:44px;font-weight:800;color:var(--brand)">${BIZ.phone}</div>
      <div style="font-size:16px;text-align:right;opacity:.8">${BIZ.site}<br>${BIZ.license}</div>
    </div>`),

  hiring: () => artBox(816, 1056, `
    <div style="position:absolute;inset:0 0 auto 0;height:500px;background:var(--brand-ink)"></div>
    <div style="position:absolute;left:64px;top:56px">${logo(22, true)}</div>
    <div style="position:absolute;left:64px;top:150px;width:700px;color:#fff;font-size:124px;font-weight:800;letter-spacing:-.035em;line-height:.95">We’re<br>hiring.</div>
    <div style="position:absolute;left:64px;top:416px;color:var(--brand);font-size:30px;font-weight:600">Licensed plumbers and apprentices</div>
    <div style="position:absolute;left:64px;top:572px;display:flex;flex-direction:column;gap:26px;font-size:30px;font-weight:500">
      ${tick('Paid training', 30)}${tick('A take-home truck', 30)}${tick('Health plan after 60 days', 30)}
    </div>
    <div style="position:absolute;left:0;right:0;bottom:0;height:150px;background:var(--brand);color:#fff;display:flex;align-items:center;justify-content:center;gap:18px;font-size:44px;font-weight:800"><span style="font-weight:500;font-size:28px;opacity:.9">Apply:</span>${BIZ.phone}</div>`),

  post: () => artBox(540, 675, `
    <div style="position:absolute;right:-70px;bottom:-60px;color:#fff;opacity:.07">${I('droplet', 380, 1.2)}</div>
    <div style="position:absolute;left:44px;top:44px;background:var(--brand);color:#fff;font-size:14px;font-weight:600;letter-spacing:.14em;border-radius:999px;padding:8px 16px">PLUMBING TIP</div>
    <div style="position:absolute;left:44px;top:118px;width:452px;color:#fff;font-size:60px;font-weight:800;letter-spacing:-.025em;line-height:1.04">5 signs your water heater is about to quit</div>
    <div style="position:absolute;left:44px;bottom:42px">${logo(15, true)}</div>
    <div style="position:absolute;right:44px;bottom:46px;color:#fff;font-size:15px;font-weight:500;display:flex;align-items:center;gap:8px;opacity:.85">Swipe ${I('arrow-right', 18, 2)}</div>`,
    'var(--brand-ink)'),

  list: () => artBox(540, 540, `
    <div style="position:absolute;inset:0 0 auto 0;height:12px;background:var(--brand)"></div>
    <div style="position:absolute;left:44px;top:52px;width:452px;font-size:42px;font-weight:800;letter-spacing:-.02em;line-height:1.06">Before you call a plumber</div>
    <div style="position:absolute;left:44px;top:182px;display:flex;flex-direction:column;gap:20px;font-size:23px;font-weight:500">
      ${['Find the shut-off valve', 'Try a plunger first', 'Note where the water is'].map((t, i) => `<div style="display:flex;align-items:center;gap:16px"><span style="width:44px;height:44px;border-radius:50%;background:var(--brand);color:#fff;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex:none">${i + 1}</span>${t}</div>`).join('')}
    </div>
    <div style="position:absolute;left:44px;bottom:40px">${logo(15)}</div>`),

  thanks: () => artBox(540, 540, `
    <div style="position:absolute;left:40px;top:18px;font-family:'Playfair Display',serif;font-size:190px;font-weight:800;color:var(--brand);line-height:1">“</div>
    <div style="position:absolute;left:44px;top:176px;width:452px;font-size:44px;font-weight:700;letter-spacing:-.02em;line-height:1.1">Thanks for trusting us with your home.</div>
    <div style="position:absolute;left:44px;bottom:40px">${logo(15)}</div>`,
    'var(--brand-soft)'),

  story: () => artBox(405, 720, `
    <div style="position:absolute;left:-90px;bottom:-90px;width:330px;height:330px;border-radius:50%;background:rgba(255,255,255,.10)"></div>
    <div style="position:absolute;left:0;right:0;top:44px;text-align:center">${logo(14, true)}</div>
    <div style="position:absolute;left:36px;top:206px;width:333px;color:#fff;font-size:62px;font-weight:800;letter-spacing:-.03em;line-height:1">Same-day repairs.</div>
    <div style="position:absolute;left:36px;top:412px;color:#fff;font-size:21px;font-weight:500;opacity:.92">Booking now for this week.</div>
    <div style="position:absolute;left:36px;right:36px;bottom:76px;height:62px;border-radius:999px;background:#fff;display:flex;align-items:center;justify-content:center;gap:10px;font-size:19px;font-weight:700">${I('phone', 20, 2.2)} ${BIZ.phone}</div>`,
    'var(--brand)'),

  card: () => artBox(525, 300, `
    <div style="position:absolute;inset:0 auto 0 0;width:14px;background:var(--brand)"></div>
    <div style="position:absolute;left:44px;top:36px">${logo(17)}</div>
    <div style="position:absolute;left:44px;bottom:36px"><div style="font-size:27px;font-weight:700;letter-spacing:-.01em">Sam Reyes</div><div style="font-size:14px;font-weight:500;opacity:.65;margin-top:4px">Owner · Master plumber</div></div>
    <div style="position:absolute;right:36px;bottom:36px;text-align:right;font-size:13.5px;font-weight:500;line-height:1.75">${BIZ.phone}<br>sam@${BIZ.site}<br>${BIZ.site}</div>`),

  postcard: () => artBox(600, 400, `
    <div style="position:absolute;inset:0 auto 0 0;width:352px;background:var(--brand-ink)"></div>
    <div style="position:absolute;left:36px;top:40px">${logo(13, true)}</div>
    <div style="position:absolute;left:36px;top:118px;width:290px;color:#fff;font-size:56px;font-weight:800;letter-spacing:-.03em;line-height:1">We miss you.</div>
    <div style="position:absolute;left:36px;top:262px;width:280px;color:#fff;font-size:15.5px;opacity:.8;line-height:1.4">It’s been a year since your last visit. Time for a check-up?</div>
    <div style="position:absolute;inset:0 0 0 352px;background:var(--brand)"></div>
    <div style="position:absolute;left:378px;right:26px;top:86px;bottom:86px;border:2.5px dashed rgba(255,255,255,.85);border-radius:16px;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center">
      <div style="font-size:52px;font-weight:800;letter-spacing:-.02em;line-height:1">$25 off</div>
      <div style="font-size:15.5px;font-weight:500;margin-top:8px">your next visit</div>
      <div style="font-size:12px;opacity:.85;margin-top:12px">Bring this card</div>
    </div>`),

  sign: () => artBox(600, 450, `
    <div style="position:absolute;inset:0;border:16px solid var(--brand)"></div>
    <div style="position:absolute;left:0;right:0;top:62px;text-align:center;font-size:19px;font-weight:600;letter-spacing:.2em;opacity:.75">ANOTHER JOB DONE RIGHT BY</div>
    <div style="position:absolute;left:0;right:0;top:124px;text-align:center">${logo(35)}</div>
    <div style="position:absolute;left:0;right:0;top:232px;text-align:center;font-size:74px;font-weight:800;letter-spacing:-.02em;color:var(--brand);line-height:1.1">${BIZ.phone}</div>
    <div style="position:absolute;left:0;right:0;top:346px;text-align:center;font-size:21px;font-weight:500;opacity:.8">${BIZ.site}</div>`),
};

/* ---------- Helpers ---------- */
function fitThumbs(root = document) {
  root.querySelectorAll('.thumb').forEach((t) => {
    const a = t.querySelector(':scope > .art');
    if (!a) return;
    const pad = +(t.dataset.pad || 0);
    const tw = t.clientWidth - 2 * pad, th = t.clientHeight - 2 * pad;
    const aw = +a.dataset.w, ah = +a.dataset.h;
    const s = Math.min(tw / aw, th / ah);
    a.style.transform = `translate(${pad + (tw - aw * s) / 2}px,${pad + (th - ah * s) / 2}px) scale(${s})`;
    if (!t.dataset.flat) a.style.boxShadow = `0 ${2 / s}px ${9 / s}px rgba(25,29,37,.16)`;
    t.dataset.scale = s;
  });
}

function board(n, title, note, inner, width, bare) {
  document.body.innerHTML = `<div class="board"><div class="cap"><span class="n">${n}</span><h1>${title}</h1><p>${note}</p></div>
    <div class="${bare ? 'bare' : 'frame'}" ${width ? `style="width:${width}px"` : ''}>${inner}</div>
    <div class="foot">Design Studio · screens for review · the business, names, prices and designs are made up</div></div>`;
}

function finish(after) {
  lucide.createIcons();
  document.fonts.ready.then(() => {
    fitThumbs();
    if (after) after();
    document.body.dataset.ready = '1';
  });
}
