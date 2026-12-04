/**
 * Putting a layout of reviews on a website, click by click for the site builders businesses use most (Reviews → On
 * your website → Add to your site, HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md "Embedding extras"). The editor shows
 * them and the Assistant gives the same words. Browser-safe.
 *
 * Two kinds of steps for each: a layout in one spot on a page (a grid, a carousel, a list, a spotlight, a badge), and
 * one in a corner of every page (a floating badge, a pop-up), which goes where a site keeps code for every page.
 * WordPress gets a small plugin (the web's lib/reviews/wp-plugin.ts); Wix and Squarespace take no outside blocks
 * without their own app review, so they get paste-it-here steps (the owner, 2026-12-04).
 */

export interface ReviewWidgetBuilder {
  readonly key: string;
  readonly name: string;
  /** A layout in one spot on a page. */
  readonly inPage: readonly string[];
  /** A floating badge or a pop-up, on every page. */
  readonly corner: readonly string[];
}

/** WordPress's first step, the same both ways: the plugin from the button under the steps. */
const WP_PLUGIN =
  'Download the plugin below. In WordPress, go to Plugins, Add New Plugin, Upload Plugin, pick the file, then Install Now and Activate.';

export const REVIEW_WIDGET_BUILDERS: readonly ReviewWidgetBuilder[] = [
  {
    key: 'wordpress',
    name: 'WordPress',
    inPage: [
      WP_PLUGIN,
      'Edit the page where the reviews go and add a Shortcode block there.',
      'Paste the shortcode below into it, then update the page.',
    ],
    corner: [
      WP_PLUGIN,
      'Go to Settings, then HandsFreeOS Reviews.',
      'Paste the address below into “On every page” and save. It shows in the corner of every page.',
    ],
  },
  {
    key: 'wix',
    name: 'Wix',
    inPage: [
      'In the Wix editor, click Add Elements (+), then Embed Code, then Embed HTML.',
      'Click Enter Code, choose Code, paste the code below and click Update.',
      'Drag the box to where the reviews go and make it tall enough for them: Wix keeps it the size you give it. Then publish.',
    ],
    corner: [
      'In your Wix dashboard, go to Settings, then Custom code (under Advanced), and click Add Custom Code.',
      'Paste the code below, choose All pages and Body - end, and click Apply.',
      'Publish. Wix runs code like this only on a premium plan with your own domain connected.',
    ],
  },
  {
    key: 'squarespace',
    name: 'Squarespace',
    inPage: [
      'Edit the page where the reviews go, click Add Block, and choose Code.',
      'Paste the code below into the block, leave it on HTML, and save the page.',
      'On the Personal or Basic plan, Squarespace won’t run the line that fits the box to the reviews, so they show in a box of a fixed height.',
    ],
    corner: [
      'Go to Settings, then Developer Tools (Advanced on some sites), then Code Injection.',
      'Paste the code below into the Footer box and save.',
      'Code Injection needs the Core plan or higher (Business or higher on older plans).',
    ],
  },
  {
    key: 'gohighlevel',
    name: 'GoHighLevel',
    inPage: [
      'Open the page in the builder and add a Custom Code element where the reviews go.',
      'Open its code editor, paste the code below and save.',
      'Publish the page.',
    ],
    corner: [
      'Open Sites, then your website or funnel, and go to its Settings.',
      'Paste the code below into “Footer tracking code” and save.',
      'Publish.',
    ],
  },
  {
    key: 'webflow',
    name: 'Webflow',
    inPage: [
      'In the Designer, open Add and drag a Code Embed element to where the reviews go.',
      'Paste the code below, then Save & Close.',
      'Publish the site. Webflow runs code like this on a paid site plan.',
    ],
    corner: [
      'Open Site settings, then Custom code.',
      'Paste the code below into “Footer code” and save.',
      'Publish the site.',
    ],
  },
  {
    key: 'other',
    name: 'Something else',
    inPage: [
      'Paste the code below where the reviews go, in an HTML or embed block.',
      'Its box grows to fit the reviews.',
      'Your web person can do this in a minute. Send them this page.',
    ],
    corner: [
      'Paste the code below just before </body> on every page, or once in your site’s template.',
      'It sits in the corner and stays out of the way of the rest of the page.',
      'Your web person can do this in a minute. Send them this page.',
    ],
  },
];
