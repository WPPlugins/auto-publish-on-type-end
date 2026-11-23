=== Auto Publish on Type End ===
Contributors: kuramotodaisuke
Tags: block editor, autosave, auto publish, productivity, writing
Requires at least: 6.2
Tested up to: 6.9
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Automatically saves or publishes posts in the block editor immediately after typing stops, with IME and conflict protection.

== Description ==

**Auto Publish on Type End** transforms the WordPress block editor into a real-time saving and publishing environment. Instead of relying on periodic background autosaves, this plugin detects when you pause typing and immediately saves or updates your post.

= Who Is This For? (Important Notice) =

* **Not for commercial or mission-critical sites:** When enabled (especially in real-time blogging mode), your edits bypass traditional drafts and go live immediately as you type. It is not suitable for public corporate websites, media outlets, or critical production sites where unfinished text must not be exposed.
* **Ideal for private note-taking:** This plugin is perfect for those using a private WordPress installation as a personal notepad—much like **Google Keep**—and for anyone (like the author!) who finds clicking the "Save" or "Update" button every single time tedious.

= Key Features =

* **Instant Save / Publish on Typing Pause:** Configurable idle delay (in milliseconds) after your last keystroke to trigger an immediate save.
* **Flexible Status Control:** Choose between updating **published posts only** (keeping drafts as drafts until you are ready) or **real-time blogging mode** (immediately publishing drafts as you write). Scheduled, private, and pending statuses are always protected from accidental publication.
* **IME Composition Protection:** Detects active IME composition (such as Japanese, Chinese, or Korean input) and waits until characters are confirmed before saving, preventing lost keystrokes.
* **Optimistic Concurrency Control:** Compares post modification timestamps (`post_modified_gmt`) via the REST API. If a newer edit was saved from another device or browser tab, overwriting is blocked with an HTTP 409 warning notice.
* **Offline Detection:** Monitors browser network connectivity, pauses auto-saving while offline with a clear warning banner, and automatically syncs once reconnected.
* **Clean Interface:** Suppresses repetitive "Post updated" snackbar popups and clears conflicting local browser autosave caches while preserving critical error alerts.

== Installation ==

1. Upload the `auto-publish-on-type-end` folder to the `/wp-content/plugins/` directory, or install the plugin through the WordPress plugins screen directly.
2. Activate the plugin through the 'Plugins' screen in WordPress.
3. Navigate to **Settings > Auto Publish** to enable the feature, choose your target post status mode, and adjust the typing idle delay (in milliseconds).

== Frequently Asked Questions ==

= Is auto-publishing enabled immediately upon activation? =

No. For safety, the feature is disabled by default so that your workflow is not unexpectedly altered. You must enable it under **Settings > Auto Publish**.

= Will my drafts or scheduled posts be published accidentally? =

By default, the plugin is set to **Published posts only**, meaning drafts remain drafts and only already-published posts are updated in real time. Scheduled (`future`), private, and pending posts are never automatically switched to public in any mode. However, if you switch to **Publish drafts immediately**, unfinished edits will go live right away—so please avoid using that mode on public commercial or critical websites.

= Will this create a lot of post revisions in my database? =

Yes. Because the post is saved every time you type and pause, WordPress will generate a massive number of post revisions, which can bloat your database. **We strongly recommend disabling post revisions completely** by adding `define( 'WP_POST_REVISIONS', false );` to your `wp-config.php` file.

= What happens if I edit the same post on two devices at once? =

The plugin checks the server's last modified timestamp before every save. If another device has saved newer changes, your current tab will block the save and display an alert so you can safely copy your text before reloading.

== Changelog ==

= 1.0.0 =
* Initial release.