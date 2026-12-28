import { browser } from '$app/env';

const KEY = 'gbridge.session';

class Session {
	token = $state<string | null>(browser ? localStorage.getItem(KEY) : null);

	set(token: string) {
		this.token = token;
		localStorage.setItem(KEY, token);
	}

	clear() {
		this.token = null;
		if (browser) localStorage.removeItem(KEY);
	}
}

export const session = new Session();

/** Current token for Convex calls ('' when signed out — the backend rejects it). */
export const tok = () => session.token ?? '';

/** Query args helper: skips the subscription while signed out. */
export function withToken<T extends Record<string, unknown>>(args: T = {} as T) {
	return session.token ? { ...args, token: session.token } : ('skip' as const);
}
