<?php
/**
 * Prints the page data (window.reinventwpApps, window.reinventwpBot) exactly as the hub class builds it,
 * for the dev server. Run through WP-CLI: see scripts/dev-data.sh.
 */
$admins = get_users( array( 'role' => 'administrator', 'number' => 1, 'fields' => 'ID' ) );
wp_set_current_user( (int) $admins[0] );
do_action( 'admin_menu' );
set_current_screen( 'toplevel_page_reinventwp-apps' );
do_action( 'admin_enqueue_scripts', 'toplevel_page_reinventwp-apps' );
foreach ( array( 'reinventwp-apps', 'reinventwp-bot' ) as $handle ) {
	$before = wp_scripts()->get_data( $handle, 'before' );
	echo is_array( $before ) ? $before[1] . "\n" : '';
}
// The site's plugins carry the last built hub class. Until a build copies a newer one into them, add the fields it
// would print (hub 2.7.0: the names for the welcome), so the dev page shows them.
echo 'window.reinventwpApps = Object.assign( ' . wp_json_encode(
	array(
		'user_name' => (string) wp_get_current_user()->display_name,
		'site_name' => wp_specialchars_decode( (string) get_bloginfo( 'name' ), ENT_QUOTES ),
	)
) . ', window.reinventwpApps );' . "\n";
