import { loadPublicCatalog } from '#lib/server/catalog.ts';

// The home page is rendered on the server so search engines and AI assistants read real content and real prices.
export const ssr = true;
// Live prices and structured data: rendered by the Worker on request (cached at the edge for a few minutes).
export const prerender = false;

export const load = async () => ({ indexable: true, catalog: await loadPublicCatalog() });
