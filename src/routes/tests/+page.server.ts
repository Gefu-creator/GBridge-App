import { loadPublicCatalog } from '#lib/server/catalog.ts';

// Server-rendered: the full price list is in the HTML for search engines and AI assistants.
export const ssr = true;
// Live prices and structured data: rendered by the Worker on request (cached at the edge for a few minutes).
export const prerender = false;

export const load = async () => ({ indexable: true, catalog: await loadPublicCatalog() });
