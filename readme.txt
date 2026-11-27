=== Auto Publish on Type End ===
Contributors: kuramotodaisuke
Donate link: https://paypal.me/kuramotodaisuke
Tags: autosave, auto publish, block editor, gutenberg, real-time
Requires at least: 6.2
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.1.3
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Automatically publishes or updates posts in the block editor as soon as you stop typing, with IME support, post-type control, and revision management.

== Description ==

**Auto Publish on Type End** transforms the WordPress block editor into a seamless, distraction-free writing environment—similar to Google Keep or modern cloud note-taking apps. There is no need to repeatedly click "Save draft" or "Update" while writing; your content is saved or published automatically the moment you pause typing.

Designed for both real-time publishing and private personal note-taking, the plugin includes built-in safeguards to prevent broken Japanese/CJK input, database bloat, and multi-device overwrites.

= Key Features =

* **Zero-Click Auto Save & Publish:** Automatically triggers saving or publishing after a customizable idle delay (default: 800 ms) once typing stops.
* **Target Post Types Selection:** Choose exactly which post types (Posts, Pages, or custom post types) use real-time saving/publishing, leaving others untouched with standard WordPress behavior.
* **Post Revisions Control:** Prevent database bloat caused by frequent saves by automatically disabling post revisions while real-time saving is active (or globally), while respecting existing `WP_POST_REVISIONS` settings in `wp-config.php`.
* **Flexible Publishing Modes:**
  * *Published posts only (Recommended):* Immediately updates already published posts while keeping drafts, scheduled, and private posts in their current status.
  * *Publish drafts immediately:* Instantly publishes new posts and drafts as soon as you stop typing (scheduled and private statuses remain protected).
* **IME Composition Detection:** Accurately detects Japanese, Chinese, and Korean (IME) character conversion so saves never interrupt mid-typing or break uncommitted text.
* **Optimistic Concurrency Control:** Prevents accidental overwrites if the same post was modified more recently in another browser tab or device.
* **Offline Protection:** Automatically pauses saving when your internet connection drops and resumes seamlessly once you are back online.

== Installation ==

1. Upload the `auto-publish-on-type-end` folder to the `/wp-content/plugins/` directory, or install the plugin directly through the WordPress plugins screen.
2. Activate the plugin through the **Plugins** screen in WordPress.
3. Go to **Settings > Auto Publish** to enable the feature and configure your preferred post types, publish mode, typing idle delay, and revision control.

== Frequently Asked Questions ==

= How can I be sure my changes have been properly saved? =

If there are unsaved changes remaining, your browser will display its standard confirmation alert when you try to navigate away or close the page, so you will not accidentally lose your work. If you have configured a long **Typing Idle Delay**, simply wait until the delay has elapsed and the save completes, or click the standard WordPress **Save** / **Update** button manually at any time.

= Will frequent auto-saving bloat my WordPress database with hundreds of revisions? =

No, if you enable the built-in revision control. Under **Settings > Auto Publish**, select **"Disable revisions while Auto Save / Publish is enabled (Recommended)"**. If you have already disabled revisions globally via `define( 'WP_POST_REVISIONS', false );` in your `wp-config.php` file, the plugin automatically detects this and respects your configuration.

= Can I use this only for blog posts or a custom post type, and exclude Pages? =

Yes. In **Settings > Auto Publish**, use the **Target Post Types** checkboxes to select only the post types you want to automate. Unchecked post types (such as Pages) will continue to use the standard WordPress editor behavior.

= Is it safe for Japanese or other IME-based languages? =

Yes. The plugin monitors `compositionstart` and `compositionend` events inside the block editor canvas, ensuring auto-save is paused while you are converting characters.

= When writing long texts in Japanese/Chinese/Korean (CJK), why does the final character or punctuation sometimes disappear? =

Due to how the WordPress block editor (Gutenberg) synchronizes RichText blocks with server responses during background saves, rapid continuous typing in IME-based languages (such as Japanese, Chinese, or Korean) can occasionally cause a save request to complete right as you confirm the final punctuation (e.g., "。"), overwriting it. To prevent this, try increasing the **Typing Idle Delay** (e.g., to `1000`–`1500` ms) in **Settings > Auto Publish**, or press **Enter** to start a new paragraph block after finishing a sentence.

= Can I use this for private personal notes? =

Yes. Set a post's visibility to **Private** (or keep it as a **Draft**) and use the default *"Published posts only"* mode. Your private notes will update in real time across devices without ever becoming public.

= What happens if I edit the same post on two devices at once? =

The plugin checks the post's last modified timestamp (`post_modified_gmt`) before every save. If a newer version exists on the server, the save is blocked with a warning notice so your newer edits are never overwritten.

== Screenshots ==

1. Plugin settings page under Settings > Auto Publish, featuring post type selection, publish mode, typing delay, and revision control.
2. Distraction-free real-time writing in the block editor without manual save clicks.

== Changelog ==

= 1.1.3 =
* Improved debounce timer behavior so saves do not trigger while you are still typing or confirming IME conversions, waiting until typing completely stops for the configured Typing Idle Delay.
* Added an FAQ entry explaining browser leave alerts for unsaved changes and manual saving when using long idle delays.

= 1.1.2 =
* Prevented save timers from firing while a save request is actively in flight, and automatically rescheduled a follow-up save upon completion if unpersisted edits remain.

= 1.1.1 =
* Improved IME composition handling by immediately canceling pending save timers on `compositionstart` and rescheduling cleanly on `compositionend`.
* Added FAQ guidance for continuous CJK text input and Typing Idle Delay tuning.

= 1.1.0 =
* Added **Target Post Types** setting to choose which post types (Posts, Pages, custom post types) use real-time saving/publishing.
* Added **Post Revisions Control** setting to dynamically disable post revisions while active (with automatic detection of `WP_POST_REVISIONS` in `wp-config.php`).
* Scoped editor scripts, autosave interval overrides, and REST concurrency checks strictly to selected post types.

= 1.0.0 =
* Initial release.
* Real-time save/publish on typing end with configurable idle delay.
* IME composition detection, offline protection, and optimistic concurrency control.

== Upgrade Notice ==

= 1.1.3 =
Resets the idle timer on every keystroke and IME confirmation so saving only occurs after you completely finish typing, even with long idle delay settings.