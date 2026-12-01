/* Design Studio boards: one function per screen. Open board.html#<number>. */
const B = (ic, label, cls = 'btn-secondary', size = 16) => `<span class="btn ${cls}">${ic ? I(ic, size, 1.75) : ''}${label}</span>`;
const thumb = (art, pad = 16, extra = '') => `<div class="thumb" data-pad="${pad}" ${extra}>${ART[art]()}</div>`;

const DESIGNS = [
  ['flyer', 'Spring drain special', 'Flyer · 8.5 × 11 in', 'Changed 2 hours ago'],
  ['post', 'Water heater tips', 'Post · 1080 × 1350', 'Changed yesterday'],
  ['card', 'Sam’s business card', 'Business card · 3.5 × 2 in', 'Changed Nov 24'],
  ['postcard', 'We miss you postcard', 'Postcard · 6 × 4 in', 'Changed Nov 21', 'For Dana Smith'],
  ['sign', 'Yard sign', 'Yard sign · 24 × 18 in', 'Changed Nov 18'],
  ['story', 'Same-day repairs story', 'Story · 1080 × 1920', 'Changed Nov 12'],
  ['hiring', 'Now hiring flyer', 'Flyer · 8.5 × 11 in', 'Changed Nov 3'],
  ['thanks', 'Thank-you post', 'Square post · 1080 × 1080', 'Changed Oct 29'],
];

const dcard = ([art, name, kind, when, who]) => `<div class="card dcard">
  ${who ? `<span class="chip who">${I('user', 12, 2)}${who}</span>` : ''}
  ${thumb(art)}
  <div class="b"><div class="t"><div class="nm">${name}</div><div class="mt">${kind}</div><div class="mt">${when}</div></div><span class="more">${I('ellipsis', 18, 1.75)}</span></div>
</div>`;

const designsMain = () => `<main class="main">
  <div class="pagehead">
    <div><h1 class="h1">Designs</h1><p class="sub">Flyers, posts, cards and signs for ${BIZ.name}</p></div>
    <div class="acts">${B('layout-template', 'Browse templates')}${B('plus', 'New design', 'btn-primary')}</div>
  </div>
  <div class="toolbar">
    <div class="input" style="width:300px">${I('search', 16, 1.75)}Search designs</div>
    <div class="seg"><span class="on">All</span><span>To post</span><span>To print</span></div>
    <span class="count">8 designs</span>
  </div>
  <div class="grid" style="grid-template-columns:repeat(4,1fr)">${DESIGNS.map(dcard).join('')}</div>
</main>`;

/* ---------- 1. The Add-ons page ---------- */
function b1() {
  const cap = (label, text) => `<li><b>${label}</b><span>${text}</span></li>`;
  board(1, 'Where a business finds it', 'On the Add-ons page, free, with one button to add it. Nobody gets it until they add it.', `<div class="app">${sidebar('Add-ons', { ds: false })}
    <main class="main"><div style="max-width:860px">
      <h1 class="h1">Add-ons</h1>
      <p class="sub" style="max-width:760px">Add-ons add features to HandsFreeOS for particular kinds of work. Turn one off and its screens are hidden, with its data kept for when it’s back on. Only an owner can delete an add-on’s data.</p>
      <h2 class="sec2">In this business</h2>
      <div class="card empty"><b>Nothing added yet</b><span>Add-ons you add show here, with whether each one is on.</span></div>
      <h2 class="sec2">Available to add</h2>
      <p class="secd">Adding one asks first if it needs another add-on too.</p>
      <div class="card addon ring">
        <div class="top">
          <span class="tile">${I('palette', 18)}</span>
          <div style="flex:1;min-width:0"><h3>Design Studio <span class="badge free">Free</span></h3>
            <p class="sum">Make flyers, posts, business cards and signs in your own brand.</p></div>
          ${B('', 'Install', 'btn-primary btn-sm')}
        </div>
        <div class="more">
          <p>Start from a ready size or a template that already has your logo, color and font in it. Change the words and pictures, then download it or use it in HandsFreeOS.</p>
          <div class="cols">
            <div><h4>What it lets you do</h4><ul>
              ${cap('Make a design', 'Flyers, social posts, business cards, postcards and signs, in ready sizes.')}
              ${cap('Start from a template', 'Each one opens in your logo, color and font.')}
              ${cap('Download it', 'A picture to post, or a PDF ready for a print shop.')}
              ${cap('Use it in HandsFreeOS', 'Save it to Your pictures, or add it to a customer.')}
            </ul></div>
            <div><h4>What it needs</h4><p>Nothing else.</p></div>
          </div>
        </div>
      </div>
    </div></main></div>`);
  finish();
}

/* ---------- 2. The side menu ---------- */
function b2() {
  board(2, 'In the side menu', 'One row, like every add-on. Its pages pop out beside it.', `<div class="app" style="width:820px">${sidebar('Design Studio')}
    <div style="width:1200px;flex:none;display:flex">${designsMain()}</div>
    <div class="flyout" id="fly"><div class="fh">Design Studio</div>
      <a class="on">${I('layout-grid')}Designs</a><a>${I('layout-template')}Templates</a></div>
  </div>`, 820);
  finish(() => {
    const app = document.querySelector('.app').getBoundingClientRect();
    const row = document.getElementById('ds-row').getBoundingClientRect();
    const fly = document.getElementById('fly');
    fly.style.left = `${row.right - app.left + 6}px`;
    fly.style.top = `${row.top - app.top - 1}px`;
  });
}

/* ---------- 3. Designs ---------- */
function b3() {
  board(3, 'Designs', 'Everything the business has made, newest first. A design made for a customer says so.', `<div class="app">${sidebar('Design Studio')}${designsMain()}</div>`);
  finish();
}

/* ---------- 4. New design ---------- */
function b4() {
  const size = (name, dims, w, h, on) => {
    const k = 54 / Math.max(w, h);
    return `<div class="size ${on ? 'on' : ''}"><div class="shape"><span style="width:${Math.round(w * k)}px;height:${Math.round(h * k)}px"></span></div><b>${name}</b><i>${dims}</i></div>`;
  };
  board(4, 'New design', 'Pick where it’s going and the size is right from the start.', `<div class="app">${sidebar('Design Studio')}${designsMain()}
    <div class="scrim"></div>
    <div class="dialog" style="width:780px">
      <div class="dlg-h"><div><h2>New design</h2><p>Pick a size. Each one is ready for where it’s going.</p></div><span class="x">${I('x', 18, 1.75)}</span></div>
      <div class="dlg-b">
        <div class="sect">To post</div>
        <div class="sizes" style="grid-template-columns:repeat(4,1fr)">
          ${size('Post', '1080 × 1350', 4, 5)}${size('Square post', '1080 × 1080', 1, 1)}${size('Story', '1080 × 1920', 9, 16)}${size('Wide post', '1200 × 630', 1200, 630)}
        </div>
        <div class="sect" style="margin-top:20px">To print</div>
        <div class="sizes" style="grid-template-columns:repeat(5,1fr)">
          ${size('Flyer', '8.5 × 11 in', 8.5, 11, true)}${size('Business card', '3.5 × 2 in', 3.5, 2)}${size('Postcard', '6 × 4 in', 6, 4)}${size('Poster', '18 × 24 in', 18, 24)}${size('Yard sign', '24 × 18 in', 24, 18)}
        </div>
        <div class="sect" style="margin-top:20px">Your own size</div>
        <div class="own"><div class="input">Width</div><span class="x">${I('x', 14, 1.75)}</span><div class="input">Height</div>
          <div class="input filled" style="width:112px">Inches<span class="end">${I('chevron-down', 15, 1.75)}</span></div></div>
      </div>
      <div class="dlg-f">${B('', 'Cancel', 'btn-ghost')}${B('layout-template', 'Start from a template')}${B('', 'Start blank', 'btn-primary')}</div>
    </div></div>`);
  finish();
}

/* ---------- 5. Templates ---------- */
function b5() {
  const T = [
    ['flyer', 'Seasonal special', 'Flyer'], ['flyerLight', 'New service', 'Flyer', true], ['hiring', 'Now hiring', 'Flyer'],
    ['post', 'Tip of the week', 'Post'], ['story', 'Announcement', 'Story'],
    ['list', 'Checklist', 'Square post'], ['thanks', 'Thank you', 'Square post'], ['card', 'Clean and simple', 'Business card'],
    ['postcard', 'We miss you', 'Postcard'], ['sign', 'Job site', 'Yard sign'],
  ];
  const tcard = ([art, name, kind, hover]) => `<div class="card dcard tcard ${hover ? 'hover' : ''}">${thumb(art, 14)}
    ${hover ? `<div class="over">${B('', 'Use this template', 'btn-primary')}</div>` : ''}
    <div class="b"><div class="t"><div class="nm">${name}</div><div class="mt">${kind}</div></div></div></div>`;
  board(5, 'Templates', 'Every template already wears the business’s logo, color and font. No setup.', `<div class="app">${sidebar('Design Studio')}<main class="main">
    <div class="pagehead"><div><h1 class="h1">Templates</h1><p class="sub">Pick one, change the words, and it’s yours.</p></div>
      <div class="acts">${B('plus', 'New design', 'btn-primary')}</div></div>
    <div class="card kit"><span class="lbl">Shown in your brand kit</span><span class="sep"></span>
      <span class="it lgbox"><span class="lg" style="font-size:12.5px"><span class="mk">${I('droplet', 14, 2.4)}</span>${BIZ.name}</span></span>
      <span class="it"><span class="dot"></span>#E2572B</span>
      <span class="it" style="font-family:Poppins,sans-serif">${I('type', 16, 1.75)}Poppins</span>
      <a>Change your brand kit</a></div>
    <div class="pills"><span class="pill on">All</span><span class="pill">Flyers</span><span class="pill">Social posts</span><span class="pill">Business cards</span><span class="pill">Postcards</span><span class="pill">Signs</span>
      <span class="sep"></span><span class="pill">Your templates</span><span class="count">40 templates</span></div>
    <div class="grid" style="grid-template-columns:repeat(5,1fr);gap:18px">${T.map(tcard).join('')}</div>
  </main></div>`);
  finish();
}

/* ---------- 6. The editor ---------- */
function editor() {
  const rail = [['layout-template', 'Templates'], ['type', 'Words', true], ['image', 'Pictures'], ['shapes', 'Shapes'], ['swatch-book', 'Brand kit'], ['layers', 'Layers']];
  const det = (label, value) => `<div class="det"><div class="t"><i>${label}</i><b>${value}</b></div>${I('plus', 16, 1.75)}</div>`;
  const hs = [[0, 0], [50, 0], [100, 0], [0, 50], [100, 50], [0, 100], [50, 100], [100, 100]];
  return `<div class="ed">
    <div class="ed-top">
      ${B('arrow-left', 'Designs', 'btn-ghost')}<span class="sep"></span>
      <span class="name">Spring drain special</span><span class="kind">Flyer · 8.5 × 11 in</span>
      <span class="saved">${I('check', 14, 2)}Saved</span>
      <span class="sp"></span>
      <span class="btn btn-ghost btn-icon">${I('undo-2', 17, 1.75)}</span><span class="btn btn-ghost btn-icon" style="opacity:.4">${I('redo-2', 17, 1.75)}</span>
      <span class="zoom">${I('minus', 15, 1.75)}<span>66%</span>${I('plus', 15, 1.75)}</span>
      ${B('history', 'Earlier versions', 'btn-ghost')}
      <span class="sep"></span>
      ${B('', 'Use in HandsFreeOS')}${B('download', 'Download', 'btn-primary')}
    </div>
    <div class="ed-body">
      <div class="rail">${rail.map(([ic, l, on]) => `<a class="${on ? 'on' : ''}">${I(ic, 20, 1.5)}${l}</a>`).join('')}</div>
      <div class="lpanel">
        <h2>Words</h2><p class="hint">Click one to add it to the page.</p>
        <div class="addw" style="font-size:22px;font-weight:800;letter-spacing:-.02em;margin-top:14px">Add a heading</div>
        <div class="addw" style="font-size:16px;font-weight:600">Add a subheading</div>
        <div class="addw" style="font-size:13px;font-weight:400">Add a line of body words</div>
        <div class="sect">Your details</div>
        <p class="hint" style="margin-bottom:6px">Straight from your business settings, so there’s nothing to retype.</p>
        ${det('Business name', BIZ.name)}${det('Phone', BIZ.phone)}${det('Website', BIZ.site)}${det('Address', BIZ.address)}${det('License number', BIZ.license)}
      </div>
      <div class="stagewrap">
        <div class="stage" id="stage"><div class="thumb page" id="page">${ART.flyer()}</div>
          <div class="guide" id="guide"></div><div class="guidelabel" id="guidelabel">Centered on the page</div>
          <div class="sel" id="sel"><span class="stem"></span><span class="rot">${I('rotate-cw', 12, 2.2)}</span>${hs.map(([x, y]) => `<span class="h" style="left:${x}%;top:${y}%"></span>`).join('')}</div>
        </div>
        <div class="pages"><span class="thumb pg on" data-flat="1">${ART.flyer()}</span><span class="addp">${I('plus', 15, 1.75)}Add a page</span><span class="cnt">Page 1 of 1</span></div>
      </div>
      <div class="rpanel">
        <h2>Words</h2><p class="hint">The phone number at the bottom</p>
        <div class="f"><label>Font <span class="badge brand">Brand font</span></label>
          <div class="input filled" style="font-family:Poppins,sans-serif">Poppins<span class="end">${I('chevron-down', 15, 1.75)}</span></div></div>
        <div class="f"><label>Size and weight</label><div class="frow">
          <div class="input filled" style="flex:none;width:84px">64<span class="end">${I('chevrons-up-down', 14, 1.75)}</span></div>
          <div class="input filled">Extra bold<span class="end">${I('chevron-down', 15, 1.75)}</span></div></div></div>
        <div class="f"><div class="frow" style="justify-content:space-between">
          <span class="ibtns"><span class="on">${I('bold', 16, 2)}</span><span>${I('italic', 16, 2)}</span><span>${I('underline', 16, 2)}</span></span>
          <span class="ibtns"><span>${I('align-left', 16, 2)}</span><span class="on">${I('align-center', 16, 2)}</span><span>${I('align-right', 16, 2)}</span></span></div></div>
        <div class="f"><label>Color</label><div class="sws">
          <span class="sw on" style="background:#fff"></span><span class="sw" style="background:var(--brand)"></span><span class="sw" style="background:var(--brand-ink)"></span><span class="sw" style="background:var(--brand-soft)"></span><span class="sw" style="background:#191d25"></span><span class="sw" style="border-style:dashed">${I('plus', 13, 2)}</span></div>
          <p class="hint" style="margin-top:8px">Your brand colors come first.</p></div>
        <div class="rule"></div>
        <div class="f" style="margin-top:16px"><label>Line up on the page</label><div class="frow" style="justify-content:space-between">
          <span class="ibtns"><span>${I('align-start-vertical', 16, 1.75)}</span><span class="on">${I('align-center-vertical', 16, 1.75)}</span><span>${I('align-end-vertical', 16, 1.75)}</span></span>
          <span class="ibtns"><span>${I('align-start-horizontal', 16, 1.75)}</span><span>${I('align-center-horizontal', 16, 1.75)}</span><span>${I('align-end-horizontal', 16, 1.75)}</span></span></div></div>
        <div class="f"><label>In front or behind</label><div class="rbtns">${B('bring-to-front', 'Bring forward', 'btn-secondary btn-sm', 15)}${B('send-to-back', 'Send back', 'btn-secondary btn-sm', 15)}</div></div>
        <div class="rule"></div>
        <div class="f" style="margin-top:16px"><div class="rbtns">${B('lock', 'Lock', 'btn-secondary btn-sm', 15)}${B('copy', 'Copy', 'btn-secondary btn-sm', 15)}<span class="btn btn-secondary btn-sm danger">${I('trash-2', 15, 1.75)}Remove</span></div></div>
      </div>
    </div>
  </div>`;
}
function placeSelection() {
  const stage = document.getElementById('stage').getBoundingClientRect();
  const page = document.getElementById('page').getBoundingClientRect();
  const el = document.querySelector('#page [data-el="phone"]').getBoundingClientRect();
  const sel = document.getElementById('sel');
  Object.assign(sel.style, { left: `${el.left - stage.left - 3}px`, top: `${el.top - stage.top - 1}px`, width: `${el.width + 6}px`, height: `${el.height + 2}px` });
  const cx = page.left - stage.left + page.width / 2;
  Object.assign(document.getElementById('guide').style, { left: `${cx - 0.75}px`, top: `${page.top - stage.top}px`, height: `${page.height}px` });
  Object.assign(document.getElementById('guidelabel').style, { left: `${cx}px`, top: `${page.bottom - stage.top + 9}px` });
}
function b6() {
  board(6, 'The editor', 'Click anything to change it. Here the phone number is picked, and a line shows it’s centered.', editor());
  finish(placeSelection);
}

/* ---------- 7. Download or use ---------- */
function b7() {
  const ft = (name, note, on) => `<div class="radio ${on ? 'on' : ''}"><b><span class="dotr"></span>${name}</b><i>${note}</i></div>`;
  const use = (ic, name, note, btn) => `<div class="userow"><span class="tile">${I(ic, 17)}</span><div class="t"><b>${name}</b><i>${note}</i></div>${B('', btn, 'btn-secondary btn-sm')}</div>`;
  board(7, 'Download it, or use it', 'A file for posting or a print shop, or straight into the rest of HandsFreeOS.', `${editor()}
    <div class="scrim"></div>
    <div class="dialog" style="width:580px">
      <div class="dlg-h"><div><h2>Download or use</h2><p>Spring drain special · Flyer · 8.5 × 11 in</p></div><span class="x">${I('x', 18, 1.75)}</span></div>
      <div class="dlg-b">
        <div class="sect">Download</div>
        <div class="ftype">${ft('PNG', 'Best for posting')}${ft('JPG', 'A smaller file')}${ft('PDF', 'Best for printing', true)}</div>
        <div class="check"><span class="box">${I('check', 13, 3)}</span><div>Add print edges and cut marks<i>For a print shop. Leave it off to print it yourself.</i></div></div>
        <div style="margin-top:16px">${B('download', 'Download PDF', 'btn-primary')}</div>
        <div class="dlg-split"></div>
        <div class="sect">Use it in HandsFreeOS</div>
        ${use('images', 'Save to Your pictures', 'Then pick it on a form, an email or a booking page.', 'Save')}
        ${use('user-plus', 'Add to a customer', 'It shows with their files and in their history.', 'Choose')}
      </div>
    </div>`);
  finish(placeSelection);
}

/* ---------- 8. On the phone ---------- */
function b8() {
  const status = `<div class="status"><span>9:41</span><span class="r">${I('signal', 16, 2.2)}${I('wifi', 16, 2.2)}${I('battery-full', 22, 1.8)}</span></div><div class="island"></div>`;
  const tabs = `<div class="tabs">${[['house', 'Home'], ['inbox', 'Inbox'], ['square-kanban', 'Pipeline'], ['calendar-days', 'Calendar'], ['ellipsis', 'More', true]].map(([ic, l, on]) => `<a class="${on ? 'on' : ''}">${I(ic, 23, 1.6)}${l}</a>`).join('')}</div><div class="homebar"></div>`;
  const prow = ([art, name, kind, when]) => `<div class="prow"><div class="thumb" data-pad="5">${ART[art]()}</div><div class="t"><b>${name}</b><i>${kind.split(' · ')[0]} · ${when}</i></div>${I('chevron-right', 18, 1.75)}</div>`;
  const pf = (label, value, focus) => `<div class="pf"><label>${label}</label><div class="pin ${focus ? 'focus' : ''}">${value}${focus ? '<span class="caret"></span>' : ''}</div></div>`;
  board(8, 'On the phone', 'See a design, share it, or fix its words. Moving things around stays on the computer.', `<div class="phones">
    <div class="phonecol"><div class="phone">${status}
      <div class="ptop"><span class="back">${I('chevron-left', 24, 2)}More</span><span class="ttl">Designs</span><span></span></div>
      <div class="pbody"><div class="psearch">${I('search', 17, 1.9)}Search designs</div>${DESIGNS.slice(0, 7).map(prow).join('')}</div>
      ${tabs}</div><p><b>Designs</b>, under More</p></div>
    <div class="phonecol"><div class="phone">${status}
      <div class="ptop"><span class="back">${I('chevron-left', 24, 2)}Designs</span><span class="ttl">Spring drain special</span><span></span></div>
      <div class="pbody"><div class="thumb pview" data-pad="18">${ART.flyer()}</div>
        <p class="pmeta">Flyer · 8.5 × 11 in · Changed 2 hours ago</p>
        <div class="pbtns"><span class="pbtn s">${I('pencil', 18, 2)}Change words</span><span class="pbtn p">${I('share', 18, 2)}Share</span></div>
        <p class="pnote">To move things or swap pictures, open it on a computer.</p></div>
      ${tabs}</div><p><b>One design</b>: share it or change its words</p></div>
    <div class="phonecol"><div class="phone">${status}
      <div class="ptop"><span class="pl">Cancel</span><span class="ttl">Change words</span><span class="act">Save</span></div>
      <div class="pbody" style="padding-top:12px">
        ${pf('Small heading', 'SPRING SPECIAL')}${pf('Heading', 'Clogged drain? Gone today.')}${pf('Price', '$89', true)}${pf('Under the price', 'through May 31')}
        ${pf('Line 1', 'Same-day visits, 7 days a week')}${pf('Line 2', 'A price before we start')}${pf('Line 3', 'Licensed and insured')}${pf('Phone', BIZ.phone)}
      </div><div class="homebar"></div></div><p><b>Change words</b>: one box for each line on the design</p></div>
  </div>`, null, true);
  finish();
}

// A Map, so only these eight names answer: nothing a link's # could name reaches anything else.
const BOARDS = new Map([
  ['1', b1], ['2', b2], ['3', b3], ['4', b4], ['5', b5], ['6', b6], ['7', b7], ['8', b8],
]);
