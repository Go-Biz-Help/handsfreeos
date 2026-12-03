#!/usr/bin/env node
/**
 * Writes Design Studio's icons (packages/core/src/addons/design/icons.ts) from the Lucide set the web app already
 * ships (lucide-react, ISC license): the ones picked below, each flattened to a single outline of moves, lines and
 * curves on a 24 by 24 grid, so the editor and the worker draw them with a few lines of code and no SVG reader.
 *
 *   node scripts/design-icons.mjs          write the file
 *   node scripts/design-icons.mjs --check  fail when the file isn't what this would write
 *
 * To add an icon: add its Lucide name under a group below, with the words it should be found by, and run this again.
 * A name Lucide doesn't have stops the run.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'packages/core/src/addons/design/icons.ts');
const lucide = dirname(
  createRequire(join(root, 'apps/web/package.json')).resolve('lucide-react/package.json'),
);

/** [Lucide's name, what we call it, more words it's found by] */
const GROUPS = {
  contact: [
    ['phone', 'Phone', 'call telephone number'],
    ['phone-call', 'Phone ringing', 'call now telephone'],
    ['smartphone', 'Cell phone', 'mobile text app'],
    ['mail', 'Envelope', 'email letter message'],
    ['mail-open', 'Open envelope', 'email newsletter read'],
    ['message-circle', 'Speech bubble', 'chat text message talk'],
    ['message-square', 'Message', 'chat text comment review'],
    ['at-sign', 'At sign', 'email handle social'],
    ['globe', 'Globe', 'website web online world'],
    ['map-pin', 'Map pin', 'address location place find us'],
    ['map', 'Map', 'directions area service area'],
    ['navigation', 'Direction arrow', 'directions gps navigate'],
    ['send', 'Paper plane', 'send message submit'],
    ['link', 'Link', 'website url chain'],
    ['wifi', 'Wi-Fi', 'internet wireless free wifi'],
    ['share-2', 'Share', 'social refer send'],
    ['megaphone', 'Megaphone', 'announcement news sale promotion'],
    ['bell', 'Bell', 'reminder alert notification'],
    ['mouse-pointer-click', 'Click', 'book online tap press'],
  ],
  marks: [
    ['check', 'Check mark', 'yes done included tick'],
    ['circle-check', 'Check in a circle', 'yes done approved included'],
    ['badge-check', 'Verified badge', 'certified licensed approved trusted'],
    ['x', 'X mark', 'no close cancel'],
    ['plus', 'Plus', 'add more and'],
    ['circle-plus', 'Plus in a circle', 'add more new'],
    ['minus', 'Minus', 'less remove dash'],
    ['arrow-right', 'Arrow right', 'next go forward'],
    ['arrow-left', 'Arrow left', 'back previous'],
    ['arrow-up', 'Arrow up', 'rise increase top'],
    ['arrow-down', 'Arrow down', 'drop decrease below'],
    ['arrow-up-right', 'Arrow up and right', 'growth open link'],
    ['chevron-right', 'Chevron right', 'next more bullet'],
    ['chevrons-right', 'Double chevron', 'fast next hurry'],
    ['circle-arrow-right', 'Arrow in a circle', 'next go button'],
    ['star', 'Star', 'review rating favorite five star'],
    ['heart', 'Heart', 'love favorite care thanks'],
    ['thumbs-up', 'Thumbs up', 'like good recommend review'],
    ['sparkles', 'Sparkles', 'new clean shine special magic'],
    ['zap', 'Lightning bolt', 'fast electric power energy'],
    ['flame', 'Flame', 'hot fire heat deal'],
    ['award', 'Award ribbon', 'best winner prize quality'],
    ['trophy', 'Trophy', 'winner best champion prize'],
    ['crown', 'Crown', 'premium best king vip'],
    ['medal', 'Medal', 'winner veteran award'],
    ['gem', 'Gem', 'premium quality diamond jewelry'],
    ['shield', 'Shield', 'protect safe security insured'],
    ['shield-check', 'Shield with a check', 'insured protected guarantee warranty safe'],
    ['lock', 'Padlock', 'secure private locked safe'],
    ['info', 'Info', 'information details about'],
    ['triangle-alert', 'Warning', 'caution alert emergency danger'],
    ['percent', 'Percent', 'discount off sale savings'],
    ['hash', 'Hashtag', 'number social tag'],
    ['infinity', 'Infinity', 'unlimited forever lifetime'],
  ],
  business: [
    ['calendar', 'Calendar', 'date schedule book appointment'],
    ['calendar-check', 'Calendar with a check', 'booked appointment schedule confirmed'],
    ['calendar-days', 'Calendar days', 'dates schedule month event'],
    ['clock', 'Clock', 'hours time open'],
    ['alarm-clock', 'Alarm clock', 'reminder early time limited'],
    ['timer', 'Stopwatch', 'fast quick same day time'],
    ['hourglass', 'Hourglass', 'limited time ends soon wait'],
    ['dollar-sign', 'Dollar sign', 'price money cost save'],
    ['credit-card', 'Credit card', 'pay payment cards accepted'],
    ['wallet', 'Wallet', 'pay money savings budget'],
    ['banknote', 'Cash', 'money pay dollars financing'],
    ['receipt', 'Receipt', 'invoice bill estimate quote'],
    ['tag', 'Price tag', 'sale price deal label'],
    ['ticket', 'Ticket', 'coupon event admission raffle'],
    ['gift', 'Gift', 'present free bonus gift card holiday'],
    ['shopping-cart', 'Shopping cart', 'shop buy order store'],
    ['shopping-bag', 'Shopping bag', 'shop buy retail store'],
    ['store', 'Storefront', 'shop business location open'],
    ['package', 'Box', 'delivery shipping order product'],
    ['truck', 'Truck', 'delivery moving service van shipping'],
    ['briefcase', 'Briefcase', 'business work job hiring'],
    ['building-2', 'Office building', 'commercial company business'],
    ['landmark', 'Bank', 'finance government loan'],
    ['handshake', 'Handshake', 'deal partner trust agreement'],
    ['file-text', 'Document', 'paper contract form estimate'],
    ['clipboard-check', 'Clipboard with a check', 'checklist inspection done estimate'],
    ['clipboard-list', 'Clipboard list', 'checklist inspection plan'],
    ['pen-line', 'Pen', 'sign write signature'],
    ['printer', 'Printer', 'print copy'],
    ['camera', 'Camera', 'photo photography pictures'],
    ['video', 'Video camera', 'video film record'],
    ['mic', 'Microphone', 'podcast speak sing karaoke'],
    ['music', 'Music note', 'song live music band'],
    ['book-open', 'Open book', 'read learn menu guide'],
    ['graduation-cap', 'Graduation cap', 'school class training learn'],
    ['lightbulb', 'Light bulb', 'idea tip electric lighting'],
    ['target', 'Target', 'goal aim focus results'],
    ['trending-up', 'Trending up', 'growth increase results sales'],
    ['chart-column', 'Bar chart', 'results numbers report growth'],
    ['search', 'Magnifying glass', 'find search inspect look'],
    ['laptop', 'Laptop', 'computer online website tech'],
    ['headset', 'Headset', 'support help call center'],
  ],
  trades: [
    ['house', 'House', 'home residential real estate'],
    ['wrench', 'Wrench', 'repair fix plumber mechanic service'],
    ['hammer', 'Hammer', 'build repair carpenter construction'],
    ['drill', 'Drill', 'install build tools handyman'],
    ['paintbrush', 'Paintbrush', 'paint painter painting'],
    ['paint-roller', 'Paint roller', 'paint painter walls'],
    ['paint-bucket', 'Paint bucket', 'paint color painter'],
    ['ruler', 'Ruler', 'measure estimate custom size'],
    ['scissors', 'Scissors', 'haircut salon barber cut coupon'],
    ['axe', 'Axe', 'tree wood firewood removal'],
    ['shovel', 'Shovel', 'dig landscaping garden snow'],
    ['hard-hat', 'Hard hat', 'construction contractor safety builder'],
    ['construction', 'Barrier', 'construction work zone roadwork'],
    ['plug', 'Plug', 'electric electrician power outlet'],
    ['fan', 'Fan', 'air cooling hvac ventilation'],
    ['air-vent', 'Air vent', 'hvac air conditioning duct heating'],
    ['thermometer', 'Thermometer', 'temperature heat hvac weather'],
    ['snowflake', 'Snowflake', 'cold winter ac cooling snow'],
    ['droplet', 'Water drop', 'water plumbing leak clean'],
    ['droplets', 'Water drops', 'water plumbing wash sprinkler'],
    ['shower-head', 'Shower', 'bathroom plumbing water'],
    ['bath', 'Bathtub', 'bathroom remodel plumbing'],
    ['bed', 'Bed', 'bedroom hotel sleep mattress'],
    ['sofa', 'Sofa', 'furniture living room upholstery'],
    ['lamp', 'Lamp', 'lighting furniture home'],
    ['door-open', 'Open door', 'doors entry open house welcome'],
    ['fence', 'Fence', 'fencing yard gate'],
    ['key-round', 'Key', 'locksmith keys real estate rental'],
    ['car', 'Car', 'auto vehicle detailing mechanic'],
    ['car-front', 'Car from the front', 'auto vehicle repair wash'],
    ['bus', 'Bus', 'shuttle transport tour'],
    ['bike', 'Bicycle', 'bike cycling repair'],
    ['plane', 'Airplane', 'travel flight airport'],
    ['sailboat', 'Sailboat', 'boat marina lake'],
    ['fuel', 'Gas pump', 'gas fuel station'],
    ['washing-machine', 'Washing machine', 'laundry appliance repair'],
    ['refrigerator', 'Refrigerator', 'appliance repair kitchen'],
    ['trash-2', 'Trash can', 'junk removal waste cleanup'],
    ['recycle', 'Recycle', 'recycling green eco'],
    ['spray-can', 'Spray can', 'cleaning pest paint'],
    ['bug', 'Bug', 'pest control insects'],
    ['paw-print', 'Paw print', 'pets dog cat vet grooming'],
    ['dog', 'Dog', 'pets dog walking grooming'],
    ['cat', 'Cat', 'pets cat vet'],
    ['warehouse', 'Garage', 'garage storage warehouse'],
    ['cog', 'Gear', 'settings mechanic parts service'],
  ],
  food: [
    ['utensils', 'Fork and knife', 'restaurant food dining eat'],
    ['utensils-crossed', 'Crossed fork and knife', 'restaurant food menu catering'],
    ['coffee', 'Coffee cup', 'cafe coffee tea breakfast'],
    ['cup-soda', 'Soda cup', 'drink soft drink fast food'],
    ['pizza', 'Pizza', 'pizza slice italian food'],
    ['cake', 'Cake', 'birthday bakery dessert celebration'],
    ['cake-slice', 'Slice of cake', 'bakery dessert sweet'],
    ['cookie', 'Cookie', 'bakery snack sweet'],
    ['ice-cream-cone', 'Ice cream', 'dessert summer treat'],
    ['beer', 'Beer', 'bar brewery pub drinks'],
    ['wine', 'Wine glass', 'bar wine drinks dinner'],
    ['martini', 'Cocktail', 'bar drinks happy hour'],
    ['chef-hat', 'Chef hat', 'chef kitchen cooking catering'],
    ['apple', 'Apple', 'fruit healthy grocery school'],
    ['carrot', 'Carrot', 'vegetable healthy farm'],
    ['salad', 'Salad', 'healthy lunch vegetarian'],
    ['sandwich', 'Sandwich', 'lunch deli food'],
    ['popcorn', 'Popcorn', 'movie snack fun'],
    ['party-popper', 'Party popper', 'celebrate party grand opening congratulations'],
    ['gamepad-2', 'Game controller', 'games kids fun arcade'],
    ['dumbbell', 'Dumbbell', 'gym fitness workout training'],
    ['tent', 'Tent', 'camping outdoor event rental'],
    ['drama', 'Theater masks', 'theater show arts'],
    ['palette', 'Paint palette', 'art design creative class'],
  ],
  nature: [
    ['sun', 'Sun', 'summer sunny solar bright'],
    ['moon', 'Moon', 'night evening sleep'],
    ['cloud', 'Cloud', 'weather sky'],
    ['cloud-rain', 'Rain cloud', 'rain weather storm gutter'],
    ['cloud-snow', 'Snow cloud', 'snow winter weather'],
    ['cloud-lightning', 'Storm cloud', 'storm lightning damage'],
    ['umbrella', 'Umbrella', 'rain insurance cover protect'],
    ['wind', 'Wind', 'air breeze storm'],
    ['rainbow', 'Rainbow', 'color kids pride'],
    ['leaf', 'Leaf', 'green eco natural fall lawn'],
    ['tree-pine', 'Pine tree', 'tree christmas forest'],
    ['tree-deciduous', 'Tree', 'tree service landscaping shade'],
    ['trees', 'Trees', 'landscaping park forest'],
    ['flower-2', 'Flower', 'spring garden florist'],
    ['sprout', 'Sprout', 'grow garden new lawn organic'],
    ['mountain', 'Mountain', 'outdoor hiking adventure'],
    ['waves', 'Waves', 'water pool beach lake'],
    ['sunrise', 'Sunrise', 'morning early new day'],
    ['earth', 'Earth', 'world planet global eco'],
  ],
  people: [
    ['user', 'Person', 'customer owner profile'],
    ['users', 'People', 'team family group customers'],
    ['baby', 'Baby', 'kids family daycare'],
    ['smile', 'Smiley face', 'happy friendly satisfied'],
    ['laugh', 'Laughing face', 'happy fun joy'],
    ['hand', 'Hand', 'stop hello wave'],
    ['hand-heart', 'Hand with a heart', 'care give donate charity'],
    ['heart-handshake', 'Heart handshake', 'care community support thanks'],
    ['accessibility', 'Accessibility', 'accessible wheelchair'],
    ['stethoscope', 'Stethoscope', 'doctor health medical clinic'],
    ['heart-pulse', 'Heartbeat', 'health wellness fitness medical'],
    ['pill', 'Pill', 'pharmacy medicine health'],
    ['cross', 'Medical cross', 'medical health first aid church'],
    ['glasses', 'Glasses', 'eye vision optometrist'],
    ['shirt', 'T-shirt', 'clothing apparel laundry merch'],
    ['footprints', 'Footprints', 'walk steps kids pets'],
    ['church', 'Church', 'church chapel wedding'],
    ['school', 'School', 'school education class'],
    ['flag', 'Flag', 'flag patriotic veteran goal'],
    ['eye', 'Eye', 'see look vision watch'],
    ['ear', 'Ear', 'hearing listen audiology'],
    ['brain', 'Brain', 'mind therapy learning smart'],
  ],
};

const GROUP_NAMES = {
  contact: 'Contact',
  marks: 'Marks and arrows',
  business: 'Business',
  trades: 'Home and trades',
  food: 'Food and fun',
  nature: 'Nature and weather',
  people: 'People and health',
};

// ------------------------------------------------------------------------------------------------ SVG to an outline

const round = (n) => {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
};

/** A path's letters and numbers, in order. */
function tokens(d) {
  const out = [];
  const number = /-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
  let i = 0;
  // An arc's two flags are one digit each, and SVG lets them run into the next number: "0 00-2.4".
  let arc = false;
  let nth = 0;
  while (i < d.length) {
    const c = d[i];
    if (/[\s,]/.test(c)) {
      i++;
    } else if (/[MmLlHhVvCcSsQqTtAaZz]/.test(c)) {
      out.push(c);
      arc = c === 'A' || c === 'a';
      nth = 0;
      i++;
    } else if (arc && (nth % 7 === 3 || nth % 7 === 4)) {
      if (c !== '0' && c !== '1') throw new Error(`an arc's flag was expected at ${i} in ${d}`);
      out.push(Number(c));
      nth++;
      i++;
    } else {
      number.lastIndex = i;
      const m = number.exec(d);
      if (!m) throw new Error(`a number was expected at ${i} in ${d}`);
      out.push(Number(m[0]));
      nth++;
      i = number.lastIndex;
    }
  }
  return out;
}

/** An arc as SVG says it, from where the pen is, as cubic curves. */
function arcToCubics(x1, y1, rx, ry, turn, large, sweep, x2, y2) {
  if (rx === 0 || ry === 0) return [['L', x2, y2]];
  const phi = (turn * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const coef = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angle = (ux, uy, vx, vy) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    let a = Math.acos(Math.min(1, Math.max(-1, dot / len)));
    if (ux * vy - uy * vx < 0) a = -a;
    return a;
  };
  const start = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let sweepBy = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && sweepBy > 0) sweepBy -= 2 * Math.PI;
  if (sweep && sweepBy < 0) sweepBy += 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(sweepBy) / (Math.PI / 2) - 1e-9));
  const each = sweepBy / parts;
  const k = (4 / 3) * Math.tan(each / 4);
  const at = (t) => {
    const ct = Math.cos(t);
    const st = Math.sin(t);
    return {
      x: cx + rx * ct * cos - ry * st * sin,
      y: cy + rx * ct * sin + ry * st * cos,
      dx: -rx * st * cos - ry * ct * sin,
      dy: -rx * st * sin + ry * ct * cos,
    };
  };
  const out = [];
  for (let i = 0; i < parts; i++) {
    const a = at(start + i * each);
    const b = at(start + (i + 1) * each);
    out.push(['C', a.x + k * a.dx, a.y + k * a.dy, b.x - k * b.dx, b.y - k * b.dy, b.x, b.y]);
  }
  // The end is the one SVG named, exactly.
  out[out.length - 1][5] = x2;
  out[out.length - 1][6] = y2;
  return out;
}

/** A path's `d` as moves, lines, cubic curves and closes, all from the grid's corner. */
function flatten(d) {
  const t = tokens(d);
  const out = [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let lastC = null;
  let lastQ = null;
  const num = () => {
    const n = t[i++];
    if (typeof n !== 'number') throw new Error(`a number was expected in ${d}`);
    return n;
  };
  while (i < t.length) {
    if (typeof t[i] === 'string') cmd = t[i++];
    else if (cmd === 'M') cmd = 'L';
    else if (cmd === 'm') cmd = 'l';
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case 'M':
        x = ox + num();
        y = oy + num();
        sx = x;
        sy = y;
        out.push(['M', x, y]);
        lastC = lastQ = null;
        break;
      case 'L':
        x = ox + num();
        y = oy + num();
        out.push(['L', x, y]);
        lastC = lastQ = null;
        break;
      case 'H':
        x = ox + num();
        out.push(['L', x, y]);
        lastC = lastQ = null;
        break;
      case 'V':
        y = oy + num();
        out.push(['L', x, y]);
        lastC = lastQ = null;
        break;
      case 'C': {
        const c = [ox + num(), oy + num(), ox + num(), oy + num(), ox + num(), oy + num()];
        out.push(['C', ...c]);
        lastC = [c[2], c[3]];
        lastQ = null;
        x = c[4];
        y = c[5];
        break;
      }
      case 'S': {
        const c1 = lastC ? [2 * x - lastC[0], 2 * y - lastC[1]] : [x, y];
        const c = [ox + num(), oy + num(), ox + num(), oy + num()];
        out.push(['C', ...c1, ...c]);
        lastC = [c[0], c[1]];
        lastQ = null;
        x = c[2];
        y = c[3];
        break;
      }
      case 'Q':
      case 'T': {
        const q =
          cmd.toUpperCase() === 'Q'
            ? [ox + num(), oy + num()]
            : lastQ
              ? [2 * x - lastQ[0], 2 * y - lastQ[1]]
              : [x, y];
        const ex = ox + num();
        const ey = oy + num();
        out.push([
          'C',
          x + (2 / 3) * (q[0] - x),
          y + (2 / 3) * (q[1] - y),
          ex + (2 / 3) * (q[0] - ex),
          ey + (2 / 3) * (q[1] - ey),
          ex,
          ey,
        ]);
        lastQ = q;
        lastC = null;
        x = ex;
        y = ey;
        break;
      }
      case 'A': {
        const rx = num();
        const ry = num();
        const turn = num();
        const large = num();
        const sweep = num();
        const ex = ox + num();
        const ey = oy + num();
        out.push(...arcToCubics(x, y, rx, ry, turn, !!large, !!sweep, ex, ey));
        x = ex;
        y = ey;
        lastC = lastQ = null;
        break;
      }
      case 'Z':
        out.push(['Z']);
        x = sx;
        y = sy;
        lastC = lastQ = null;
        break;
      default:
        throw new Error(`"${cmd}" isn't a path letter this reads`);
    }
  }
  return out;
}

const n = (v, fallback = 0) => (v === undefined ? fallback : Number(v));

/** One SVG element as a path's `d`. */
function elementPath(tag, a) {
  switch (tag) {
    case 'path':
      return a.d;
    case 'line':
      return `M${n(a.x1)} ${n(a.y1)}L${n(a.x2)} ${n(a.y2)}`;
    case 'polyline':
    case 'polygon': {
      const p = String(a.points)
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      let d = `M${p[0]} ${p[1]}`;
      for (let i = 2; i < p.length; i += 2) d += `L${p[i]} ${p[i + 1]}`;
      return tag === 'polygon' ? `${d}Z` : d;
    }
    case 'circle':
    case 'ellipse': {
      const cx = n(a.cx);
      const cy = n(a.cy);
      const rx = n(tag === 'circle' ? a.r : a.rx);
      const ry = n(tag === 'circle' ? a.r : a.ry);
      return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
    }
    case 'rect': {
      const x = n(a.x);
      const y = n(a.y);
      const w = n(a.width);
      const h = n(a.height);
      const rx = Math.min(n(a.rx, n(a.ry)), w / 2);
      const ry = Math.min(n(a.ry, n(a.rx)), h / 2);
      if (!rx || !ry) return `M${x} ${y}h${w}v${h}h${-w}Z`;
      return (
        `M${x + rx} ${y}h${w - 2 * rx}a${rx} ${ry} 0 0 1 ${rx} ${ry}v${h - 2 * ry}` +
        `a${rx} ${ry} 0 0 1 ${-rx} ${ry}h${-(w - 2 * rx)}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}` +
        `v${-(h - 2 * ry)}a${rx} ${ry} 0 0 1 ${rx} ${-ry}Z`
      );
    }
    default:
      throw new Error(`a <${tag}> isn't something this reads`);
  }
}

/** A Lucide icon as one outline: "M12 2L3 7C…Z", every number from the grid's corner, two decimals at most. */
function outlineOf(name) {
  let src = readFileSync(join(lucide, 'dist/esm/icons', `${name}.mjs`), 'utf8');
  // An old name is one line that hands on the icon's new file.
  const handsOn = /export \{ default \} from '\.\/([a-z0-9-]+)\.mjs'/.exec(src);
  if (handsOn) src = readFileSync(join(lucide, 'dist/esm/icons', `${handsOn[1]}.mjs`), 'utf8');
  const at = src.indexOf('const __iconData = ');
  const end = src.indexOf('\n};', at);
  if (at < 0 || end < 0) throw new Error(`${name}: Lucide's file isn't laid out as expected`);
  const data = vm.runInNewContext(`(${src.slice(at + 'const __iconData = '.length, end + 2)})`);
  if (data.size !== 24) throw new Error(`${name}: not on a 24 grid`);
  let d = '';
  for (const [tag, attrs] of data.node)
    for (const c of flatten(elementPath(tag, attrs))) d += c[0] + c.slice(1).map(round).join(' ');
  return d;
}

// ------------------------------------------------------------------------------------------------ the file

const seen = new Set();
const rows = [];
for (const [group, list] of Object.entries(GROUPS))
  for (const [name, label, words] of list) {
    if (seen.has(name)) throw new Error(`${name} is listed twice`);
    seen.add(name);
    let d;
    try {
      d = outlineOf(name);
    } catch (e) {
      throw new Error(`${name}: ${e.message}`);
    }
    rows.push(
      `  { key: ${JSON.stringify(name)}, name: ${JSON.stringify(label)}, group: ${JSON.stringify(group)}, words: ${JSON.stringify(words)}, d: ${JSON.stringify(d)} },`,
    );
  }

const file = `/**
 * Design Studio's icons (docs/designstudio.md, "Icons"): simple line drawings a business puts on a flyer or a post,
 * a phone beside its number, a check beside each point. Each is one outline on a 24 by 24 grid, drawn as a line two
 * units thick with round ends, in whatever color it's given. Browser-safe and pure.
 *
 * WRITTEN BY scripts/design-icons.mjs: change the list there and run it again; don't edit this file by hand.
 *
 * The drawings are from Lucide (https://lucide.dev), used under its ISC license:
 *
 *   ISC License. Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2026 as part of Feather (MIT).
 *   All other copyright (c) for Lucide are held by Lucide Contributors 2026.
 *
 *   Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby
 *   granted, provided that the above copyright notice and this permission notice appear in all copies.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING
 *   ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL,
 *   DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
 *   WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE
 *   USE OR PERFORMANCE OF THIS SOFTWARE.
 */

/** The side of the grid every icon is drawn on, and how thick its line is there. */
export const ICON_GRID = 24;
export const ICON_LINE = 2;

export const DESIGN_ICON_GROUPS = ${JSON.stringify(Object.keys(GROUPS))} as const;
export type DesignIconGroup = (typeof DESIGN_ICON_GROUPS)[number];
export const DESIGN_ICON_GROUP_NAMES: Readonly<Record<DesignIconGroup, string>> = ${JSON.stringify(GROUP_NAMES, null, 2)};

export interface DesignIcon {
  /** What a drawing keeps it by. Never renamed. */
  readonly key: string;
  /** What it's called on screen and to a screen reader. */
  readonly name: string;
  readonly group: DesignIconGroup;
  /** More words it's found by. */
  readonly words: string;
  /** Its outline: M (move), L (line), C (curve) and Z (close), each followed by its numbers. */
  readonly d: string;
}

// prettier-ignore
export const DESIGN_ICONS: readonly DesignIcon[] = [
${rows.join('\n')}
];

const BY_KEY: ReadonlyMap<string, DesignIcon> = new Map(DESIGN_ICONS.map((i) => [i.key, i]));

export const designIcon = (key: string): DesignIcon | null => BY_KEY.get(key) ?? null;
export const isDesignIcon = (key: unknown): key is string =>
  typeof key === 'string' && BY_KEY.has(key);
/** What an icon is called; "Icon" for one that isn't in the set. */
export const designIconName = (key: string): string => BY_KEY.get(key)?.name ?? 'Icon';

/** One stroke of an outline: a move, a line, a curve or a close, with its numbers. */
export type IconStroke = readonly ['M' | 'L', number, number] | readonly ['C', number, number, number, number, number, number] | readonly ['Z'];

const read = new Map<string, readonly IconStroke[]>();

/** An icon's outline as strokes to draw, read once. Empty for one that isn't in the set. */
export function iconStrokes(key: string): readonly IconStroke[] {
  const had = read.get(key);
  if (had) return had;
  const out: IconStroke[] = [];
  const d = BY_KEY.get(key)?.d ?? '';
  for (const m of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const nums = m[2]!.trim() ? m[2]!.trim().split(' ').map(Number) : [];
    out.push([m[1], ...nums] as unknown as IconStroke);
  }
  read.set(key, out);
  return out;
}

/**
 * The icons a search finds, best first: its name starting with what was typed, then its name holding it, then its
 * other words. Everything in a group when nothing is typed.
 */
export function findDesignIcons(typed: string, group?: DesignIconGroup | null): DesignIcon[] {
  const q = typed.trim().toLowerCase();
  const pool = group ? DESIGN_ICONS.filter((i) => i.group === group) : DESIGN_ICONS;
  if (!q) return [...pool];
  const score = (i: DesignIcon): number => {
    const name = i.name.toLowerCase();
    if (name.startsWith(q)) return 0;
    if (name.includes(q)) return 1;
    if (\` \${i.words} \${i.key.replace(/-/g, ' ')} \`.includes(\` \${q}\`)) return 2;
    return i.words.includes(q) ? 3 : -1;
  };
  return pool
    .map((i) => ({ i, s: score(i) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s)
    .map((x) => x.i);
}
`;

if (process.argv.includes('--check')) {
  if (readFileSync(out, 'utf8') !== file) {
    console.error(
      'packages/core/src/addons/design/icons.ts is stale: run node scripts/design-icons.mjs',
    );
    process.exit(1);
  }
  console.log(`✓ ${rows.length} icons, as scripts/design-icons.mjs writes them.`);
} else {
  writeFileSync(out, file);
  console.log(`wrote ${rows.length} icons to ${out}`);
}
