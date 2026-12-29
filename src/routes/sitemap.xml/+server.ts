import { BUILD_DATE, PUBLIC_PAGES } from '#lib/seo/site.ts';
import { loadPublicCatalog } from '#lib/server/catalog.ts';
import { text } from '#lib/server/text.ts';

import type { RequestHandler } from './$types';

export const prerender = false;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Public routes only. /tests reports the date prices last changed, taken from the catalog itself. */
export const GET: RequestHandler = async ({ url }) => {
	const catalog = await loadPublicCatalog();
	const pricesChanged = catalog.length ? new Date(Math.max(...catalog.map((t) => t.updatedAt))).toISOString().slice(0, 10) : BUILD_DATE;
	const rows = PUBLIC_PAGES.map((p) => {
		const lastmod = p.path === '/tests' ? pricesChanged : BUILD_DATE;
		return `<url><loc>${esc(url.origin + p.path)}</loc><lastmod>${lastmod}</lastmod><changefreq>${p.changefreq}</changefreq><priority>${p.priority.toFixed(1)}</priority></url>`;
	}).join('\n');
	return text(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows}\n</urlset>\n`, 'application/xml', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400');
};
