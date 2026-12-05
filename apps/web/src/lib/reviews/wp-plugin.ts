/**
 * The HandsFreeOS Reviews plugin for WordPress (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md "Embedding extras": "WordPress
 * gets a small plugin"), downloaded from /embed/v1/handsfreeos-reviews.zip with this app's address written in. It does
 * two things, both with the layout's address copied from Reviews → On your website → Add to your site:
 *
 * - `[handsfreeos_reviews url="…"]` in a Shortcode block: the layout in one spot, in a box that grows to fit
 *   (the same frame and /embed/v1/reviews.js as the code to paste: core's reviewWidgetSnippet);
 * - Settings → HandsFreeOS Reviews → On every page: a floating badge or a pop-up in a corner of every page
 *   (/embed/v1/reviews-float.js).
 *
 * It keeps nothing about visitors and calls nothing on the server: the visitor's browser loads the layout from us, as
 * with the pasted code. Only a layout's own address is taken (`/r/<site>/w/<id>`), so the box can't be pointed
 * anywhere else. The zip is stored, not squeezed, so it needs nothing to build.
 */

export const WP_PLUGIN_VERSION = '1.0.0';

const pluginPhp = (app: string): string => `<?php
/**
 * Plugin Name:       HandsFreeOS Reviews
 * Plugin URI:        https://handsfreeos.com
 * Description:       Show your reviews from HandsFreeOS on your site: a shortcode for a layout in one spot, and a floating badge or pop-up on every page.
 * Version:           ${WP_PLUGIN_VERSION}
 * Requires at least: 5.0
 * Requires PHP:      7.0
 * Author:            HandsFreeOS
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       handsfreeos-reviews
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Where the reviews come from: the HandsFreeOS app this was downloaded from. */
define( 'HANDSFREEOS_REVIEWS_APP', '${app}' );

/**
 * A layout's address as copied from HandsFreeOS (Reviews, On your website, Add to your site), without anything after
 * its path; an empty string for anything that isn't one.
 */
function handsfreeos_reviews_url( $raw ) {
	$url = esc_url_raw( trim( (string) $raw ), array( 'https', 'http' ) );
	if ( '' === $url ) {
		return '';
	}
	$parts = wp_parse_url( $url );
	if ( empty( $parts['host'] ) || empty( $parts['path'] ) ) {
		return '';
	}
	if ( ! preg_match( '#^/r/[A-Za-z0-9-]{1,64}/w/[0-9a-fA-F-]{36}/?$#', $parts['path'] ) ) {
		return '';
	}
	$port = isset( $parts['port'] ) ? ':' . (int) $parts['port'] : '';
	return $parts['scheme'] . '://' . $parts['host'] . $port . rtrim( $parts['path'], '/' );
}

/** [handsfreeos_reviews url="…"]: the layout in one spot, in a box that grows to fit it. */
function handsfreeos_reviews_shortcode( $atts ) {
	$atts = shortcode_atts(
		array(
			'url'    => '',
			'height' => '480',
			'title'  => __( 'Reviews', 'handsfreeos-reviews' ),
		),
		$atts,
		'handsfreeos_reviews'
	);
	$url = handsfreeos_reviews_url( $atts['url'] );
	if ( '' === $url ) {
		// Only someone who can edit the page sees why it's empty; visitors see nothing.
		if ( current_user_can( 'edit_posts' ) ) {
			return '<p>' . esc_html__( 'HandsFreeOS Reviews: this shortcode needs a layout’s address. In HandsFreeOS, open Reviews, then the layout, and copy the shortcode under Add to your site.', 'handsfreeos-reviews' ) . '</p>';
		}
		return '';
	}
	wp_enqueue_script(
		'handsfreeos-reviews',
		HANDSFREEOS_REVIEWS_APP . '/embed/v1/reviews.js',
		array(),
		null,
		array(
			'in_footer' => true,
			'strategy'  => 'async',
		)
	);
	$height = max( 80, min( 5000, absint( $atts['height'] ) ) );
	return sprintf(
		'<iframe src="%s" title="%s" width="100%%" height="%d" style="border:0" loading="lazy"></iframe>',
		esc_url( $url . '?embed=1' ),
		esc_attr( $atts['title'] ),
		$height
	);
}
add_shortcode( 'handsfreeos_reviews', 'handsfreeos_reviews_shortcode' );

/** A floating badge or a pop-up in a corner of every page, when one is set under Settings. */
function handsfreeos_reviews_footer() {
	$url = handsfreeos_reviews_url( get_option( 'handsfreeos_reviews_corner', '' ) );
	if ( '' === $url ) {
		return;
	}
	printf(
		'<script src="%s" data-src="%s" data-title="%s" async></script>' . "\\n",
		esc_url( HANDSFREEOS_REVIEWS_APP . '/embed/v1/reviews-float.js' ),
		esc_url( $url . '?embed=1' ),
		esc_attr__( 'Reviews', 'handsfreeos-reviews' )
	);
}
add_action( 'wp_footer', 'handsfreeos_reviews_footer' );

function handsfreeos_reviews_sanitize( $value ) {
	$value = trim( (string) $value );
	if ( '' === $value ) {
		return '';
	}
	$url = handsfreeos_reviews_url( $value );
	if ( '' === $url ) {
		add_settings_error(
			'handsfreeos_reviews_corner',
			'handsfreeos_reviews_not_a_layout',
			__( 'That isn’t a layout’s address. In HandsFreeOS, open Reviews, then the floating badge or pop-up, and copy the address under Add to your site.', 'handsfreeos-reviews' )
		);
		return get_option( 'handsfreeos_reviews_corner', '' );
	}
	return $url;
}

function handsfreeos_reviews_admin_init() {
	register_setting(
		'handsfreeos_reviews',
		'handsfreeos_reviews_corner',
		array(
			'type'              => 'string',
			'sanitize_callback' => 'handsfreeos_reviews_sanitize',
			'default'           => '',
		)
	);
}
add_action( 'admin_init', 'handsfreeos_reviews_admin_init' );

function handsfreeos_reviews_admin_menu() {
	add_options_page(
		__( 'HandsFreeOS Reviews', 'handsfreeos-reviews' ),
		__( 'HandsFreeOS Reviews', 'handsfreeos-reviews' ),
		'manage_options',
		'handsfreeos-reviews',
		'handsfreeos_reviews_settings_page'
	);
}
add_action( 'admin_menu', 'handsfreeos_reviews_admin_menu' );

/** Settings, then HandsFreeOS Reviews. */
function handsfreeos_reviews_settings_page() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	?>
	<div class="wrap">
		<h1><?php echo esc_html__( 'HandsFreeOS Reviews', 'handsfreeos-reviews' ); ?></h1>
		<form method="post" action="options.php">
			<?php settings_fields( 'handsfreeos_reviews' ); ?>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row"><label for="handsfreeos_reviews_corner"><?php echo esc_html__( 'On every page', 'handsfreeos-reviews' ); ?></label></th>
					<td>
						<input type="url" class="regular-text code" id="handsfreeos_reviews_corner" name="handsfreeos_reviews_corner" value="<?php echo esc_attr( get_option( 'handsfreeos_reviews_corner', '' ) ); ?>" />
						<p class="description"><?php echo esc_html__( 'The address of a floating badge or pop-up, from Reviews, On your website, Add to your site in HandsFreeOS. It shows in a corner of every page. Leave it empty for none.', 'handsfreeos-reviews' ); ?></p>
					</td>
				</tr>
			</table>
			<?php submit_button(); ?>
		</form>
		<h2><?php echo esc_html__( 'In one spot on a page', 'handsfreeos-reviews' ); ?></h2>
		<p><?php echo esc_html__( 'Edit the page, add a Shortcode block where the reviews go, and paste the shortcode from Add to your site in HandsFreeOS. It looks like this:', 'handsfreeos-reviews' ); ?></p>
		<p><code>[handsfreeos_reviews url="https://…/r/…/w/…"]</code></p>
		<p><?php echo esc_html__( 'Either way, list this site under Sites allowed to show it in HandsFreeOS, or the reviews won’t show here.', 'handsfreeos-reviews' ); ?></p>
	</div>
	<?php
}

function handsfreeos_reviews_action_links( $links ) {
	$settings = '<a href="' . esc_url( admin_url( 'options-general.php?page=handsfreeos-reviews' ) ) . '">' . esc_html__( 'Settings', 'handsfreeos-reviews' ) . '</a>';
	array_unshift( $links, $settings );
	return $links;
}
add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), 'handsfreeos_reviews_action_links' );
`;

const readmeTxt = (): string => `=== HandsFreeOS Reviews ===
Contributors: handsfreeos
Tags: reviews, testimonials, google reviews
Requires at least: 5.0
Tested up to: 6.9
Requires PHP: 7.0
Stable tag: ${WP_PLUGIN_VERSION}
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Show your reviews from HandsFreeOS on your WordPress site.

== Description ==

Make a layout of reviews in HandsFreeOS (Reviews, On your website), then show it here:

* In one spot on a page: add a Shortcode block and paste the shortcode from Add to your site.
* In a corner of every page (a floating badge or a pop-up): go to Settings, then HandsFreeOS Reviews, and paste its address.

List this site under Sites allowed to show it in HandsFreeOS, or the reviews won't show.

The reviews load in your visitors' browsers from HandsFreeOS. The plugin keeps nothing about them.
`;

/** The plugin's address for the app, kept to the characters an address can have, for the PHP string it goes in. */
const safeOrigin = (origin: string) => origin.replace(/[^A-Za-z0-9:./-]/g, '');

// ---------- a zip, stored ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 4 Dec 2026, midnight, as a zip keeps dates: the same bytes every time for the same plugin. */
const DOS_DATE = ((2026 - 1980) << 9) | (12 << 5) | 4;

/** A zip of these files, stored as they are (method 0), with UTF-8 names. */
export function zipStored(files: readonly { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + name.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x0800, true);
    l.setUint16(8, 0, true);
    l.setUint16(10, 0, true);
    l.setUint16(12, DOS_DATE, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, f.data.length, true);
    l.setUint32(22, f.data.length, true);
    l.setUint16(26, name.length, true);
    l.setUint16(28, 0, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, 0, true);
    c.setUint16(14, DOS_DATE, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, f.data.length, true);
    c.setUint32(24, f.data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local, f.data);
    centrals.push(central);
    offset += local.length + f.data.length;
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, centralSize, true);
  e.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + end.length);
  let at = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** The plugin's zip, for WordPress's Upload Plugin: one folder, handsfreeos-reviews, with the plugin and its readme. */
export function wordpressPluginZip(appOrigin: string): Uint8Array {
  const enc = new TextEncoder();
  return zipStored([
    {
      name: 'handsfreeos-reviews/handsfreeos-reviews.php',
      data: enc.encode(pluginPhp(safeOrigin(appOrigin))),
    },
    { name: 'handsfreeos-reviews/readme.txt', data: enc.encode(readmeTxt()) },
  ]);
}
