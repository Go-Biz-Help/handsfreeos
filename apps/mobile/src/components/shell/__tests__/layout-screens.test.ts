import * as fs from 'node:fs';
import * as path from 'node:path';

import { TABS } from '../tab-bar';

/**
 * A layout's `<Stack.Screen name="…">` sets a screen's options only when the name is one of that layout's own
 * routes; any other name is passed over with a warning nobody reads on a phone. That's how the businesses' screen
 * (`w`, named `w/[workspaceId]` by mistake) kept the padding that clears the iPhone Duo's column, which held the tabs
 * off the edge of the screen, so iOS left Apple's tab bar along the bottom through three test builds (5 Dec 2026).
 */

const APP = path.join(__dirname, '../../../app');
const ROUTE = /\.(tsx|ts)$/;

/** The routes a layout in `dir` has, named as Expo Router names them. */
function routesOf(dir: string, prefix = ''): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('_') || entry.name.startsWith('+')) return [];
    if (entry.isDirectory()) {
      const inside = path.join(dir, entry.name);
      // A folder with a layout of its own is one route; without one, its screens are this layout's.
      return fs.existsSync(path.join(inside, '_layout.tsx'))
        ? [prefix + entry.name]
        : routesOf(inside, `${prefix}${entry.name}/`);
    }
    return ROUTE.test(entry.name) ? [prefix + entry.name.replace(ROUTE, '').split('.')[0]!] : [];
  });
}

function layouts(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return layouts(path.join(dir, entry.name));
    return entry.name === '_layout.tsx' ? [path.join(dir, entry.name)] : [];
  });
}

it('names only screens the layout has', () => {
  const wrong: string[] = [];
  for (const layout of layouts(APP)) {
    const routes = new Set(routesOf(path.dirname(layout)));
    const source = fs.readFileSync(layout, 'utf8');
    for (const [, name] of source.matchAll(/\.Screen\s+name="([^"]+)"/g)) {
      if (!routes.has(name!)) wrong.push(`${path.relative(APP, layout)}: "${name}"`);
    }
  }
  expect(wrong).toEqual([]);
});

it('has a folder for each of the five tabs', () => {
  const tabs = path.join(APP, 'app/w/[workspaceId]/(tabs)');
  expect(TABS.map((tab) => tab.name).sort()).toEqual(routesOf(tabs).sort());
});
