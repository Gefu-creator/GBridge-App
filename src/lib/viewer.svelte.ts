import { getContext, setContext } from 'svelte';
import type { FunctionReturnType } from 'convex/server';
import type { api } from '#convex/_generated/api.js';

export type Viewer = NonNullable<FunctionReturnType<typeof api.auth.me>>;
const KEY = Symbol('viewer');

export function provideViewer(get: () => Viewer | null | undefined) {
	setContext(KEY, get);
}

/** The signed-in user. Only call inside a portal layout (guarded, so never null). */
export function useViewer(): () => Viewer {
	const get = getContext<() => Viewer | null | undefined>(KEY);
	return () => get()!;
}
