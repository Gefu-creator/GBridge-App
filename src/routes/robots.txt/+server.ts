import { AI_BOTS, PRIVATE_PREFIXES } from '#lib/seo/site.ts';
import { text } from '#lib/server/text.ts';

import type { RequestHandler } from './$types';

export const prerender = false;

/**
 * Public pages are open to search engines and AI crawlers (named so the rule is explicit);
 * every dashboard, sign-in and payment route is disallowed. Sitemap URL follows the host serving it.
 */
export const GET: RequestHandler = ({ url }) => {
	const disallow = PRIVATE_PREFIXES.map((p) => `Disallow: ${p}`).join('\n');
	const bots = AI_BOTS.map((b) => `User-agent: ${b}\nAllow: /\n${disallow}\n`).join('\n');
	return text(`# GBridge Diagnostic Centers: crawl rules
# Public pages: / /tests /partner /verify. Dashboards and sign-in are private.
# AI assistants: see ${url.origin}/llms.txt and ${url.origin}/llms-full.txt

User-agent: *
Allow: /
${disallow}

${bots}
Sitemap: ${url.origin}/sitemap.xml
`);
};
