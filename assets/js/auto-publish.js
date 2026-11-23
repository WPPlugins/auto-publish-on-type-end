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
		showOfflineNotice();
	} );

	window.addEventListener( 'online', function () {
		isOffline = false;
		removeOfflineNotice();

		const currentEditorSelect = wp.data.select( 'core/editor' );
		if ( currentEditorSelect && currentEditorSelect.isEditedPostDirty() ) {
			const currentEditorDispatch = wp.data.dispatch( 'core/editor' );
			if ( ! isComposing ) {
				triggerSaveOrPublish( currentEditorSelect, currentEditorDispatch );
			}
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

	// --- IME Composition Detection via MutationObserver ---
	let isComposing = false;
	const setComposingTrue = () => {
		isComposing = true;
	};
	const setComposingFalse = () => {
		isComposing = false;
	};

	document.addEventListener( 'compositionstart', setComposingTrue );
	document.addEventListener( 'compositionend', setComposingFalse );

	const attachImeToEditorIframe = () => {
		const iframe = document.querySelector( 'iframe[name="editor-canvas"]' );
		if ( iframe && iframe.contentDocument && ! iframe.dataset.apoteImeAttached ) {
			iframe.contentDocument.addEventListener( 'compositionstart', setComposingTrue );
			iframe.contentDocument.addEventListener( 'compositionend', setComposingFalse );
			iframe.dataset.apoteImeAttached = 'true';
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

	let typingTimer;
	const typingInterval = Number( config.typingInterval ) || 800;

	// State cache to prevent unnecessary work during high-frequency store updates.
	let prevNoticeCount = 0;
	let prevIsDirty = false;
	let prevIsSaving = false;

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
		const isSaving = currentEditorSelect.isSavingPost();
		const isAutosaving = currentEditorSelect.isAutosavingPost();

		if ( isDirty === prevIsDirty && isSaving === prevIsSaving ) {
			return;
		}

		prevIsDirty = isDirty;
		prevIsSaving = isSaving;

		if ( isDirty && ! isSaving && ! isAutosaving && ! isOffline ) {
			clearTimeout( typingTimer );

			if ( isComposing ) {
				return;
			}

			typingTimer = setTimeout( function () {
				if ( isComposing || isOffline ) {
					return;
				}

				const latestEditorSelect = wp.data.select( 'core/editor' );
				const latestEditorDispatch = wp.data.dispatch( 'core/editor' );
				triggerSaveOrPublish( latestEditorSelect, latestEditorDispatch );
			}, typingInterval );
		}
	} );
} );