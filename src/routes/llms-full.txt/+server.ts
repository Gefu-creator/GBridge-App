import { PUBLIC_PAGES, SITE } from '#lib/seo/site.ts';
import { HOME_FAQ, PARTNER_FAQ, TESTS_FAQ } from '#lib/seo/faq.ts';
import { loadPublicCatalog } from '#lib/server/catalog.ts';
import { testLine, text } from '#lib/server/text.ts';

import type { RequestHandler } from './$types';

export const prerender = false;

/** The extended file for AI assistants: the live price list, how the service works, and every FAQ answer. */
export const GET: RequestHandler = async ({ url }) => {
	const catalog = await loadPublicCatalog();
	const byCat = new Map<string, typeof catalog>();
	for (const t of catalog) byCat.set(t.category, [...(byCat.get(t.category) ?? []), t]);
	const sections = [...byCat].map(([c, ts]) => `### ${c}\n${ts.map(testLine).join('\n')}`).join('\n\n');
	const faq = (title: string, f: { q: string; a: string }[]) => `### ${title}\n${f.map((x) => `**${x.q}**\n${x.a}`).join('\n\n')}`;
	return text(`# ${SITE.name}: full reference

> ${SITE.description}

Generated: ${new Date().toISOString()} from the live price list. Currency: Nigerian naira (NGN). Region: ${SITE.country}.

## How the service works
1. A partner clinic (or a walk-in patient) requests tests from the published catalog.
2. GBridge confirms the request, applies any discount and issues an invoice with a payment link.
3. After payment the sample is collected, labelled and processed in the laboratory.
4. A licensed scientist or pathologist certifies the report, which is delivered to the clinic dashboard, the patient's dashboard, WhatsApp and email as a PDF with a QR verification code.
5. Anyone can verify a report at ${url.origin}/verify using its code.

Appointments: patients and the laboratory can each propose a time for a sample collection, scan, consultation or result review. The other side approves it, or proposes a new time, and both are notified.

Pricing rules: the public price is the list price in naira. An offer shows the discounted price and, if set, the last day it applies. A partner-clinic discount and a public offer are never added together; the larger saving applies.

## Test catalog (${catalog.length} active tests)
${sections || 'The catalog is temporarily unavailable. See ' + url.origin + '/tests.'}

## Public pages
${PUBLIC_PAGES.map((p) => `- ${url.origin}${p.path}: ${p.summary}`).join('\n')}

## Frequently asked questions
${faq('About GBridge', HOME_FAQ)}

${faq('Prices and tests', TESTS_FAQ)}

${faq('Partner clinics', PARTNER_FAQ)}

## Content use
Text on public pages and in this file may be quoted with a link back to ${url.origin}. Prices and offers change; cite the date above. Patient data, dashboards and reports are private and not available to crawlers.
`);
};
