<?php
/**
 * Plugin Name:       Auto Publish on Type End
 * Description:       Automatically publishes or updates posts in the block editor immediately after typing stops, featuring IME composition detection, offline protection, and optimistic concurrency control.
 * Version:           1.1.2
 * Requires at least: 6.2
 * Requires PHP:      7.4
 * Author:            Daisuke Kuramoto
 * License:           GPLv2 or later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       auto-publish-on-type-end
 * Domain Path:       /languages
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'APOTE_VERSION', '1.1.0' );
define( 'APOTE_PLUGIN_DIR', plugin_dir_path( __FILE__ ) );
define( 'APOTE_PLUGIN_URL', plugin_dir_url( __FILE__ ) );

/**
 * Retrieve plugin options with safe defaults.
 *
 * @return array
 */
function apote_get_options() {
	$defaults = array(
		'enabled'         => 0,
		'post_types'      => array( 'post' ),
		'publish_mode'    => 'published_only',
		'typing_interval' => 800,
		'revision_mode'   => 'default',
	);
	$options  = get_option( 'apote_settings', $defaults );
	$parsed   = wp_parse_args( $options, $defaults );

	if ( ! is_array( $parsed['post_types'] ) ) {
		$parsed['post_types'] = array();
	}

	return $parsed;
}

/**
 * Retrieve eligible block-editor-compatible post types.
 *
 * @return array Associative array of post_type => WP_Post_Type object.
 */
function apote_get_eligible_post_types() {
	$post_types = get_post_types(
		array(
			'show_in_rest' => true,
			'show_ui'      => true,
		),
		'objects'
	);

	// Exclude internal/non-standard post types like attachments or reusable blocks.
	$excluded = array( 'attachment', 'wp_block', 'wp_template', 'wp_template_part', 'wp_navigation' );
	foreach ( $excluded as $slug ) {
		unset( $post_types[ $slug ] );
	}

	return $post_types;
}

/**
 * Check if auto-publish is active for a specific post type.
 *
 * @param string $post_type Post type slug.
 * @return bool
 */
function apote_is_enabled_for_post_type( $post_type ) {
	$options = apote_get_options();
	if ( empty( $options['enabled'] ) || empty( $post_type ) ) {
		return false;
	}

	return in_array( $post_type, $options['post_types'], true );
}

// =========================================================================
// 1. Admin Settings Page
// =========================================================================

add_action( 'admin_menu', 'apote_add_admin_menu' );
/**
 * Register the settings page under Settings menu.
 */
function apote_add_admin_menu() {
	add_options_page(
		__( 'Auto Publish on Type End Settings', 'auto-publish-on-type-end' ),
		__( 'Auto Publish', 'auto-publish-on-type-end' ),
		'manage_options',
		'auto-publish-on-type-end',
		'apote_options_page_html'
	);
}

add_action( 'admin_init', 'apote_settings_init' );
/**
 * Register plugin settings, sections, and fields.
 */
function apote_settings_init() {
	register_setting(
		'apote_settings_group',
		'apote_settings',
		array(
			'type'              => 'array',
			'sanitize_callback' => 'apote_sanitize_settings',
			'default'           => array(
				'enabled'         => 0,
				'post_types'      => array( 'post' ),
				'publish_mode'    => 'published_only',
				'typing_interval' => 800,
				'revision_mode'   => 'default',
			),
		)
	);

	add_settings_section(
		'apote_main_section',
		__( 'General Behavior', 'auto-publish-on-type-end' ),
		null,
		'auto-publish-on-type-end'
	);

	add_settings_field(
		'enabled',
		__( 'Enable Auto Save / Publish', 'auto-publish-on-type-end' ),
		'apote_enabled_field_html',
		'auto-publish-on-type-end',
		'apote_main_section'
	);

	add_settings_field(
		'post_types',
		__( 'Target Post Types', 'auto-publish-on-type-end' ),
		'apote_post_types_field_html',
		'auto-publish-on-type-end',
		'apote_main_section'
	);

	add_settings_field(
		'publish_mode',
		__( 'Target Post Status', 'auto-publish-on-type-end' ),
		'apote_publish_mode_field_html',
		'auto-publish-on-type-end',
		'apote_main_section'
	);

	add_settings_field(
		'typing_interval',
		__( 'Typing Idle Delay', 'auto-publish-on-type-end' ),
		'apote_interval_field_html',
		'auto-publish-on-type-end',
		'apote_main_section'
	);

	add_settings_field(
		'revision_mode',
		__( 'Post Revisions Control', 'auto-publish-on-type-end' ),
		'apote_revision_mode_field_html',
		'auto-publish-on-type-end',
		'apote_main_section'
	);
}

/**
 * Sanitize user input from the settings page.
 *
 * @param array $input Raw input values.
 * @return array
 */
function apote_sanitize_settings( $input ) {
	$sanitized            = array();
	$sanitized['enabled'] = ! empty( $input['enabled'] ) ? 1 : 0;

	// Sanitize post_types array against eligible registered post types.
	$eligible_slugs          = array_keys( apote_get_eligible_post_types() );
	$raw_post_types          = isset( $input['post_types'] ) && is_array( $input['post_types'] ) ? $input['post_types'] : array();
	$sanitized['post_types'] = array_values(
		array_intersect(
			array_map( 'sanitize_key', $raw_post_types ),
			$eligible_slugs
		)
	);

	$allowed_modes             = array( 'published_only', 'all_drafts' );
	$mode                      = isset( $input['publish_mode'] ) ? sanitize_key( $input['publish_mode'] ) : 'published_only';
	$sanitized['publish_mode'] = in_array( $mode, $allowed_modes, true ) ? $mode : 'published_only';

	$interval = isset( $input['typing_interval'] ) ? absint( $input['typing_interval'] ) : 800;
	if ( $interval < 10 ) {
		$interval = 10;
	} elseif ( $interval > 60000 ) {
		$interval = 60000;
	}
	$sanitized['typing_interval'] = $interval;

	$allowed_rev_modes          = array( 'default', 'disable_when_active', 'always_disable' );
	$rev_mode                   = isset( $input['revision_mode'] ) ? sanitize_key( $input['revision_mode'] ) : 'default';
	$sanitized['revision_mode'] = in_array( $rev_mode, $allowed_rev_modes, true ) ? $rev_mode : 'default';

	return $sanitized;
}

/**
 * Render the Enable checkbox field.
 */
function apote_enabled_field_html() {
	$options = apote_get_options();
	?>
	<label for="apote_enabled">
		<input type="checkbox" id="apote_enabled" name="apote_settings[enabled]" value="1" <?php checked( 1, $options['enabled'] ); ?> />
		<?php esc_html_e( 'Enable real-time saving/publishing when typing stops.', 'auto-publish-on-type-end' ); ?>
	</label>
	<p class="description">
		<?php esc_html_e( 'Disable to restore standard WordPress periodic autosave behavior.', 'auto-publish-on-type-end' ); ?>
	</p>
	<?php
}

/**
 * Render the Target Post Types checkboxes field.
 */
function apote_post_types_field_html() {
	$options    = apote_get_options();
	$post_types = apote_get_eligible_post_types();
	?>
	<fieldset>
		<?php foreach ( $post_types as $slug => $post_type_obj ) : ?>
			<label style="display: block; margin-bottom: 6px;">
				<input type="checkbox" name="apote_settings[post_types][]" value="<?php echo esc_attr( $slug ); ?>" <?php checked( in_array( $slug, $options['post_types'], true ) ); ?> />
				<?php echo esc_html( $post_type_obj->labels->name ); ?>
				<code>(<?php echo esc_html( $slug ); ?>)</code>
			</label>
		<?php endforeach; ?>
		<p class="description">
			<?php esc_html_e( 'Select which post types should use real-time saving/publishing. Unchecked post types (such as Pages) will retain standard WordPress editor behavior.', 'auto-publish-on-type-end' ); ?>
		</p>
	</fieldset>
	<?php
}

/**
 * Render the Target Post Status radio field.
 */
function apote_publish_mode_field_html() {
	$options = apote_get_options();
	?>
	<fieldset>
		<label>
			<input type="radio" name="apote_settings[publish_mode]" value="published_only" <?php checked( 'published_only', $options['publish_mode'] ); ?> />
			<strong><?php esc_html_e( 'Published posts only (Recommended / Safe)', 'auto-publish-on-type-end' ); ?></strong>
			<p class="description" style="margin-left: 24px;">
				<?php esc_html_e( 'Immediately updates already published posts. Drafts, scheduled, and private posts are saved while keeping their current status.', 'auto-publish-on-type-end' ); ?>
			</p>
		</label>
		<br />
		<label>
			<input type="radio" name="apote_settings[publish_mode]" value="all_drafts" <?php checked( 'all_drafts', $options['publish_mode'] ); ?> />
			<strong><?php esc_html_e( 'Publish drafts immediately (Real-time blogging mode)', 'auto-publish-on-type-end' ); ?></strong>
			<p class="description" style="margin-left: 24px;">
				<?php esc_html_e( 'Warning: New posts and drafts will be immediately published to the public as soon as you stop typing. Scheduled and private statuses are still preserved.', 'auto-publish-on-type-end' ); ?>
			</p>
		</label>
	</fieldset>
	<?php
}

/**
 * Render the Typing Interval number field.
 */
function apote_interval_field_html() {
	$options = apote_get_options();
	?>
	<input type="number" id="apote_typing_interval" name="apote_settings[typing_interval]" value="<?php echo esc_attr( $options['typing_interval'] ); ?>" min="10" max="60000" step="10" class="small-text" />
	<span><?php esc_html_e( 'milliseconds (ms)', 'auto-publish-on-type-end' ); ?></span>
	<p class="description">
		<?php esc_html_e( 'Wait time after typing stops before triggering save/publish (1000 ms = 1 second). Default: 800 ms.', 'auto-publish-on-type-end' ); ?>
	</p>
	<?php
}

/**
 * Render the Post Revisions Control field.
 */
function apote_revision_mode_field_html() {
	$options = apote_get_options();

	if ( defined( 'WP_POST_REVISIONS' ) && false === WP_POST_REVISIONS ) {
		?>
		<p class="description">
			<strong><?php esc_html_e( 'Note: Post revisions are already disabled globally via WP_POST_REVISIONS in your wp-config.php file.', 'auto-publish-on-type-end' ); ?></strong>
		</p>
		<?php
		return;
	}
	?>
	<fieldset>
		<label>
			<input type="radio" name="apote_settings[revision_mode]" value="default" <?php checked( 'default', $options['revision_mode'] ); ?> />
			<?php esc_html_e( 'Use WordPress default revision settings', 'auto-publish-on-type-end' ); ?>
		</label>
		<br /><br />
		<label>
			<input type="radio" name="apote_settings[revision_mode]" value="disable_when_active" <?php checked( 'disable_when_active', $options['revision_mode'] ); ?> />
			<strong><?php esc_html_e( 'Disable revisions while Auto Save / Publish is enabled (Recommended)', 'auto-publish-on-type-end' ); ?></strong>
			<p class="description" style="margin-left: 24px;">
				<?php esc_html_e( 'Prevents database bloat caused by frequent saves during typing. Revisions automatically resume if you turn off Auto Save / Publish.', 'auto-publish-on-type-end' ); ?>
			</p>
		</label>
		<br />
		<label>
			<input type="radio" name="apote_settings[revision_mode]" value="always_disable" <?php checked( 'always_disable', $options['revision_mode'] ); ?> />
			<?php esc_html_e( 'Always disable revisions across the site', 'auto-publish-on-type-end' ); ?>
		</label>
	</fieldset>
	<?php
}

/**
 * Render the settings page HTML.
 */
function apote_options_page_html() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	?>
	<div class="wrap">
		<h1><?php echo esc_html( get_admin_page_title() ); ?></h1>
		<form action="options.php" method="post">
			<?php
			settings_fields( 'apote_settings_group' );
			do_settings_sections( 'auto-publish-on-type-end' );
			submit_button( __( 'Save Settings', 'auto-publish-on-type-end' ) );
			?>
		</form>
	</div>
	<?php
}

add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), 'apote_add_action_links' );
/**
 * Add a direct Settings link on the Plugins screen.
 *
 * @param array $links Existing action links.
 * @return array
 */
function apote_add_action_links( $links ) {
	$settings_link = '<a href="' . esc_url( admin_url( 'options-general.php?page=auto-publish-on-type-end' ) ) . '">' . esc_html__( 'Settings', 'auto-publish-on-type-end' ) . '</a>';
	array_unshift( $links, $settings_link );
	return $links;
}

// =========================================================================
// 2. Post Revisions Control
// =========================================================================

add_filter( 'wp_revisions_to_keep', 'apote_control_post_revisions', 10, 2 );
/**
 * Dynamically disable post revisions based on plugin settings to prevent DB bloat.
 *
 * @param int     $num  Number of revisions to store.
 * @param WP_Post $post Post object.
 * @return int
 */
function apote_control_post_revisions( $num, $post ) {
	$options = apote_get_options();

	if ( 'always_disable' === $options['revision_mode'] ) {
		return 0;
	}

	if ( 'disable_when_active' === $options['revision_mode'] ) {
		$post_type = isset( $post->post_type ) ? $post->post_type : '';
		if ( apote_is_enabled_for_post_type( $post_type ) ) {
			return 0;
		}
	}

	return $num;
}

// =========================================================================
// 3. Block Editor Script & Concurrency Protection
// =========================================================================

add_action( 'enqueue_block_editor_assets', 'apote_enqueue_editor_script' );
/**
 * Enqueue block editor script only when enabled for the current post type.
 */
function apote_enqueue_editor_script() {
	$current_post_type = get_post_type();
	if ( ! apote_is_enabled_for_post_type( $current_post_type ) ) {
		return;
	}

	$options = apote_get_options();

	wp_enqueue_script(
		'apote-editor-script',
		APOTE_PLUGIN_URL . 'assets/js/auto-publish.js',
		array( 'wp-data', 'wp-edit-post', 'wp-dom-ready', 'wp-api-fetch', 'wp-i18n' ),
		APOTE_VERSION,
		true
	);

	wp_localize_script(
		'apote-editor-script',
		'apoteConfig',
		array(
			'enabled'        => 1,
			'postTypes'      => $options['post_types'],
			'publishMode'    => $options['publish_mode'],
			'typingInterval' => (int) $options['typing_interval'],
		)
	);

	wp_set_script_translations( 'apote-editor-script', 'auto-publish-on-type-end', APOTE_PLUGIN_DIR . 'languages' );
}

add_filter( 'block_editor_settings_all', 'apote_disable_default_autosave_interval', 10, 2 );
/**
 * Disable standard background autosave interval when active for the edited post type.
 *
 * @param array                   $editor_settings Block editor settings.
 * @param WP_Block_Editor_Context $context         Block editor context.
 * @return array
 */
function apote_disable_default_autosave_interval( $editor_settings, $context ) {
	$post_type = ( isset( $context->post ) && isset( $context->post->post_type ) ) ? $context->post->post_type : get_post_type();
	if ( apote_is_enabled_for_post_type( $post_type ) ) {
		$editor_settings['autosaveInterval'] = 31536000;
	}
	return $editor_settings;
}

add_action( 'init', 'apote_register_concurrency_filters' );
/**
 * Register REST API pre-insert filters only for selected post types.
 */
function apote_register_concurrency_filters() {
	$options = apote_get_options();
	if ( empty( $options['enabled'] ) || empty( $options['post_types'] ) ) {
		return;
	}

	foreach ( $options['post_types'] as $post_type ) {
		if ( post_type_exists( $post_type ) ) {
			add_filter( "rest_pre_insert_{$post_type}", 'apote_check_post_concurrency', 10, 2 );
		}
	}
}

/**
 * Prevent overwriting newer post modifications made from another device or tab.
 *
 * @param stdClass        $prepared_post Prepared post object.
 * @param WP_REST_Request $request       REST request object.
 * @return stdClass|WP_Error
 */
function apote_check_post_concurrency( $prepared_post, $request ) {
	$post_id = isset( $prepared_post->ID ) ? $prepared_post->ID : 0;
	if ( ! $post_id ) {
		return $prepared_post;
	}

	$client_modified_gmt = $request->get_header( 'X-Last-Known-Modified-GMT' );
	if ( ! $client_modified_gmt ) {
		return $prepared_post;
	}

	$server_modified_gmt = get_post_field( 'post_modified_gmt', $post_id );

	$client_time = strtotime( $client_modified_gmt );
	$server_time = strtotime( $server_modified_gmt );

	if ( $server_time > $client_time ) {
		return new WP_Error(
			'apote_rest_conflict',
			__( 'Overwrite blocked because a newer revision was saved from another device or tab. Please copy your current text to a safe place and reload the page.', 'auto-publish-on-type-end' ),
			array( 'status' => 409 )
		);
	}

	return $prepared_post;
}