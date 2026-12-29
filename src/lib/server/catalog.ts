import { ConvexHttpClient } from 'convex/browser';
import type { FunctionReturnType } from 'convex/server';
import { PUBLIC_CONVEX_URL } from '$app/env/public';
import { api } from '#lib/convex.ts';

export type PublicTest = FunctionReturnType<typeof api.catalog.publicList>[number];

/** One copy per Worker instance for a minute: a crawler reading /, /tests, the sitemap and llms.txt costs one database read, not four. */
const TTL_MS = 60_000;
let memo: { at: number; data: PublicTest[] } | null = null;

/**
 * The public price list, fetched on the server so crawlers and AI assistants get real prices
 * in the HTML. Never throws: if the backend is unreachable the page still renders, empty.
 */
export async function loadPublicCatalog(): Promise<PublicTest[]> {
	if (memo && Date.now() - memo.at < TTL_MS) return memo.data;
	try {
		const data = await new ConvexHttpClient(PUBLIC_CONVEX_URL).query(api.catalog.publicList, {});
		memo = { at: Date.now(), data };
		return data;
	} catch (e) {
		console.error('catalog unavailable for server render', e);
		return [];
	}
}
