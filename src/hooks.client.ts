import type { HandleClientError } from '@sveltejs/kit/hooks';

/**
 * Messages browsers give when a page's code file cannot be downloaded: the
 * connection dropped, or the tab was opened before a deploy replaced the file.
 * Chrome/Edge, Safari, Firefox, and Vite's CSS preloader respectively.
 */
const LOAD_FAILURE = /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;

function reference() {
	return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
}

/**
 * Turns unexpected browser-side failures into messages people can act on.
 * SvelteKit already reloads the page itself when it can see that a new version
 * was deployed; this covers the cases it cannot recover from on its own.
 */
export const handleError: HandleClientError = ({ kind, error, event }) => {
	if (kind !== 'unknown') return;
	const message = error instanceof Error ? error.message : String(error);
	if (LOAD_FAILURE.test(message)) {
		return { status: 503, message: 'This page could not be loaded. Check your internet connection, then try again.' };
	}
	const ref = reference();
	console.error(`[client_error] ref=${ref} path=${event.url.pathname}`, error);
	return { message: `Something went wrong while opening this page. Reference: ${ref}` };
};
