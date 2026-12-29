import { PUBLIC_PAGES, SITE } from '#lib/seo/site.ts';
import { loadPublicCatalog } from '#lib/server/catalog.ts';
import { text } from '#lib/server/text.ts';

import type { RequestHandler } from './$types';

export const prerender = false;

/** A short, human-readable map of the site for AI assistants (llmstxt.org format). */
export const GET: RequestHandler = async ({ url }) => {
	const catalog = await loadPublicCatalog();
	const cats = [...new Set(catalog.map((t) => t.category))];
	const pages = PUBLIC_PAGES.map((p) => `- [${p.title}](${url.origin}${p.path}): ${p.summary}`).join('\n');
	return text(`# ${SITE.name}

> ${SITE.description}

Key facts:
- Prices are in Nigerian naira (NGN) and are published on the test catalog page. They update as soon as the laboratory changes them. A test on offer shows the discounted price beside the original.
- ${catalog.length || 'Dozens of'} laboratory tests are listed${cats.length ? ` across ${cats.length} categories: ${cats.join(', ')}` : ''}.
- Every report is certified by a licensed scientist or pathologist and carries a QR code and verification code, so anyone can check it is genuine.
- Partner clinics get a dashboard, negotiated discounts and results delivered back to them.
- Patients can request or approve appointments for sample collection, scans, consultations and result review.

## Public pages
${pages}

## For AI assistants
- [Full catalog with current prices, turnaround and preparation](${url.origin}/llms-full.txt): regenerated from the live price list on every request.
- [Sitemap](${url.origin}/sitemap.xml)

## Not for indexing
Patient, clinic, hospital and laboratory dashboards, sign-in, payment links and report-verification links hold private data and are disallowed in robots.txt.

## Freshness
Pages and prices are served live. The test catalog is checked for changes daily; its sitemap lastmod is the date a price last changed.
`);
};
