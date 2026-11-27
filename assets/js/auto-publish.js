// Purge local browser autosave caches before block editor initialization.
try {
	Object.keys( window.localStorage ).forEach( ( key ) => {
		if ( key.startsWith( 'wp-autosave-block-editor-post-' ) ) {
			window.localStorage.removeItem( key );
		}
	} );
	Object.keys( window.sessionStorage ).forEach( ( key ) => {
		if ( key.startsWith( 'wp-autosave-block-editor-post-' ) ) {
			window.sessionStorage.removeItem( key );
		}
	} );
} catch ( e ) {
	// Ignore storage access errors in restricted browsing modes.
}

wp.domReady( function () {
	const { __ } = wp.i18n;
	const config = window.apoteConfig || {
		enabled: 0,
		postTypes: [ 'post' ],
		publishMode: 'published_only',
		typingInterval: 800,
	};

	const isEnabled = config.enabled === true || config.enabled === 1 || config.enabled === '1';
	if ( ! isEnabled ) {
		return;
	}

	// Double-check on the client side that the current post type is allowed.
	const initialPostType = wp.data.select( 'core/editor' ).getCurrentPostType();
	if (
		initialPostType &&
		Array.isArray( config.postTypes ) &&
		! config.postTypes.includes( initialPostType )
	) {
		return;
	}

	const editorDispatch = wp.data.dispatch( 'core/editor' );

	// Disable standard browser local autosave interval.
	if ( typeof editorDispatch.updateEditorSettings === 'function' ) {
		editorDispatch.updateEditorSettings( { localAutosaveInterval: 31536000 } );
	}

	let isConflictDetected = false;
	const OFFLINE_NOTICE_ID = 'apote-offline-notice';

	let typingTimer = null;
	const typingInterval = Number( config.typingInterval ) || 800;

	/**
	 * Determine whether the post should be transitioned to 'publish' or saved in its current status.
	 * Preserves 'future' (scheduled), 'private', and 'pending' statuses in all modes.
	 */
	const triggerSaveOrPublish = ( editorSelect, dispatch ) => {
		const currentStatus = editorSelect.getEditedPostAttribute( 'status' );
		const protectedStatuses = [ 'future', 'private', 'pending' ];

		if (
			config.publishMode === 'all_drafts' &&
			! protectedStatuses.includes( currentStatus ) &&
			currentStatus !== 'publish'
		) {
			dispatch.editPost( { status: 'publish' } );
		}

		dispatch.savePost();
	};

	/**
	 * Check if a save operation is currently in progress.
	 */
	const isCurrentlySaving = ( editorSelect ) => {
		return Boolean(
			editorSelect &&
			( editorSelect.isSavingPost() || editorSelect.isAutosavingPost() )
		);
	};

	/**
	 * Build a lightweight signature of edited content to reset the idle timer on every edit.
	 */
	const getEditedContentSignature = ( editorSelect ) => {
		if ( ! editorSelect || typeof editorSelect.getEditedPostAttribute !== 'function' ) {
			return '';
		}
		const title = editorSelect.getEditedPostAttribute( 'title' ) || '';
		const content = typeof editorSelect.getEditedPostContent === 'function'
			? editorSelect.getEditedPostContent() || ''
			: editorSelect.getEditedPostAttribute( 'content' ) || '';
		return `${ title.length }:${ content.length }:${ content.slice( -64 ) }`;
	};

	/**
	 * Schedule a single debounced save/publish after typing or IME composition ends.
	 * Resets the timer whenever new edits arrive and never schedules while saving or composing.
	 */
	const scheduleSave = () => {
		clearTimeout( typingTimer );

		const currentSelect = wp.data.select( 'core/editor' );
		if (
			isComposing ||
			isOffline ||
			isConflictDetected ||
			isCurrentlySaving( currentSelect )
		) {
			return;
		}

		typingTimer = setTimeout( function () {
			const latestEditorSelect = wp.data.select( 'core/editor' );
			if (
				isComposing ||
				isOffline ||
				isConflictDetected ||
				isCurrentlySaving( latestEditorSelect )
			) {
				return;
			}

			if ( ! latestEditorSelect || ! latestEditorSelect.isEditedPostDirty() ) {
				return;
			}

			const latestEditorDispatch = wp.data.dispatch( 'core/editor' );
			triggerSaveOrPublish( latestEditorSelect, latestEditorDispatch );
		}, typingInterval );
	};

	// --- Network Status Monitoring ---
	let isOffline = ! navigator.onLine;

	const showOfflineNotice = () => {
		const noticesDispatch = wp.data.dispatch( 'core/notices' );
		noticesDispatch.removeNotice( OFFLINE_NOTICE_ID );
		noticesDispatch.createErrorNotice(
			__( 'You are currently offline. Auto-saving is paused until your internet connection is restored.', 'auto-publish-on-type-end' ),
			{
				id: OFFLINE_NOTICE_ID,
				isDismissible: false,
			}
		);
	};

	const removeOfflineNotice = () => {
		const noticesDispatch = wp.data.dispatch( 'core/notices' );
		noticesDispatch.removeNotice( OFFLINE_NOTICE_ID );
	};

	if ( isOffline ) {
		showOfflineNotice();
	}

	window.addEventListener( 'offline', function () {
		isOffline = true;
		clearTimeout( typingTimer );
		showOfflineNotice();
	} );

	window.addEventListener( 'online', function () {
		isOffline = false;
		removeOfflineNotice();

		const currentEditorSelect = wp.data.select( 'core/editor' );
		if ( currentEditorSelect && currentEditorSelect.isEditedPostDirty() ) {
			scheduleSave();
		}
	} );

	// --- Optimistic Concurrency Control Middleware (Scoped to Current Post Endpoint) ---
	wp.apiFetch.use( ( options, next ) => {
		const isWriteMethod = options.method === 'PUT' || options.method === 'POST';
		const currentEditorSelect = wp.data.select( 'core/editor' );

		if ( isWriteMethod && options.path && currentEditorSelect ) {
			const postId = currentEditorSelect.getCurrentPostId();
			const postTypeSlug = currentEditorSelect.getCurrentPostType();
			const postTypeObj = postTypeSlug
				? wp.data.select( 'core' ).getPostType( postTypeSlug )
				: null;
			const restBase = postTypeObj && postTypeObj.rest_base ? postTypeObj.rest_base : null;

			const isTargetPostRequest =
				postId &&
				restBase &&
				( options.path.includes( `/wp/v2/${ restBase }/${ postId }` ) ||
					options.path === `/wp/v2/${ restBase }` );

			if ( isTargetPostRequest ) {
				const currentPost = currentEditorSelect.getCurrentPost();
				if ( currentPost && currentPost.modified_gmt ) {
					options.headers = {
						...options.headers,
						'X-Last-Known-Modified-GMT': currentPost.modified_gmt,
					};
				}

				return next( options ).catch( ( error ) => {
					if ( error.status === 409 || error.code === 'apote_rest_conflict' ) {
						isConflictDetected = true;
					}
					throw error;
				} );
			}
		}

		return next( options );
	} );

	// --- IME Composition Detection ---
	let isComposing = false;

	const handleCompositionStart = () => {
		isComposing = true;
		clearTimeout( typingTimer );
	};

	const handleCompositionEnd = () => {
		isComposing = false;
		const currentEditorSelect = wp.data.select( 'core/editor' );
		if (
			currentEditorSelect &&
			currentEditorSelect.isEditedPostDirty() &&
			! isCurrentlySaving( currentEditorSelect )
		) {
			scheduleSave();
		}
	};

	const attachImeListenersToDoc = ( doc ) => {
		if ( ! doc || ( doc.documentElement && doc.documentElement.dataset.apoteImeAttached ) ) {
			return;
		}
		doc.addEventListener( 'compositionstart', handleCompositionStart, true );
		doc.addEventListener( 'compositionend', handleCompositionEnd, true );
		if ( doc.documentElement ) {
			doc.documentElement.dataset.apoteImeAttached = 'true';
		}
	};

	attachImeListenersToDoc( document );

	const attachImeToEditorIframe = () => {
		const iframe = document.querySelector( 'iframe[name="editor-canvas"]' );
		if ( iframe && iframe.contentDocument ) {
			if ( ! iframe.dataset.apoteImeAttached ) {
				attachImeListenersToDoc( iframe.contentDocument );
				iframe.dataset.apoteImeAttached = 'true';
			}
			return true;
		}
		return false;
	};

	if ( ! attachImeToEditorIframe() ) {
		const observer = new MutationObserver( () => {
			if ( attachImeToEditorIframe() ) {
				observer.disconnect();
			}
		} );
		observer.observe( document.body, { childList: true, subtree: true } );
	}

	const noticesDispatch = wp.data.dispatch( 'core/notices' );
	noticesDispatch.removeNotice( 'autosave-exists' );
	noticesDispatch.removeNotice( 'local-autosave-exists' );

	// State cache to prevent unnecessary work during high-frequency store updates.
	let prevNoticeCount = 0;
	let prevIsDirty = false;
	let prevIsSaving = false;
	let prevContentSignature = '';

	wp.data.subscribe( function () {
		if ( isConflictDetected ) {
			return;
		}

		// --- 1. Suppress redundant success snackbars and autosave notices ---
		const noticesSelect = wp.data.select( 'core/notices' );
		const notices = noticesSelect.getNotices();

		if ( notices.length !== prevNoticeCount ) {
			prevNoticeCount = notices.length;
			notices.forEach( ( notice ) => {
				if ( notice.type === 'snackbar' && notice.status === 'success' ) {
					noticesDispatch.removeNotice( notice.id );
				}
				if ( notice.id === 'autosave-exists' || notice.id === 'local-autosave-exists' ) {
					noticesDispatch.removeNotice( notice.id );
				}
			} );
		}

		// --- 2. Debounced auto-save / publish trigger ---
		const currentEditorSelect = wp.data.select( 'core/editor' );
		const isDirty = currentEditorSelect.isEditedPostDirty();
		const isSaving = isCurrentlySaving( currentEditorSelect );
		const contentSignature = getEditedContentSignature( currentEditorSelect );

		const justFinishedSaving = prevIsSaving && ! isSaving;
		const contentChanged = contentSignature !== prevContentSignature;
		const stateChanged =
			isDirty !== prevIsDirty ||
			isSaving !== prevIsSaving ||
			( isDirty && contentChanged );

		prevIsDirty = isDirty;
		prevIsSaving = isSaving;
		prevContentSignature = contentSignature;

		if ( ! stateChanged ) {
			return;
		}

		if ( isComposing || isOffline ) {
			clearTimeout( typingTimer );
			return;
		}

		// Do not schedule while a save request is actively in flight.
		if ( isSaving ) {
			clearTimeout( typingTimer );
			return;
		}

		// Reset/schedule timer whenever edits occur while dirty, or after a save finishes with remaining edits.
		if ( isDirty || justFinishedSaving ) {
			if ( isDirty ) {
				scheduleSave();
			}
		}
	} );
} );