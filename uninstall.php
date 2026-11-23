<?php
/**
 * Fired when the plugin is uninstalled.
 *
 * @package Auto_Publish_On_Type_End
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

delete_option( 'apote_settings' );