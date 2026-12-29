/**
 * Schema.org JSON-LD builders. Each page assembles one @graph from these and renders it
 * with <SEO>; the server renders it, so crawlers that do not run JavaScript still see it.
 */
import { SITE } from './site';
import type { Faq } from './faq';
import { testPrice, type CatalogDiscount } from '#convex/lib/pricing.ts';

export type Node = Record<string, unknown>;

export const abs = (origin: string, path: string) => (path.startsWith('http') ? path : origin + path);
const id = (origin: string, frag: string) => `${origin}/#${frag}`;

export function organization(origin: string): Node {
	return {
		'@type': 'DiagnosticLab',
		'@id': id(origin, 'organization'),
		name: SITE.name,
		url: origin + '/',
		logo: { '@type': 'ImageObject', url: abs(origin, SITE.logo), width: 512, height: 512 },
		image: abs(origin, SITE.image),
		description: SITE.description,
		slogan: SITE.tagline,
		areaServed: { '@type': 'Country', name: SITE.country },
		knowsAbout: ['Clinical laboratory testing', 'Haematology', 'Clinical chemistry', 'Microbiology', 'Medical imaging', 'Molecular diagnostics']
	};
}

export function website(origin: string): Node {
	return {
		'@type': 'WebSite',
		'@id': id(origin, 'website'),
		url: origin + '/',
		name: SITE.name,
		inLanguage: SITE.locale,
		publisher: { '@id': id(origin, 'organization') },
		potentialAction: {
			'@type': 'SearchAction',
			target: { '@type': 'EntryPoint', urlTemplate: `${origin}/tests?q={search_term_string}` },
			'query-input': 'required name=search_term_string'
		}
	};
}

export function breadcrumb(origin: string, trail: { name: string; path: string }[]): Node {
	return {
		'@type': 'BreadcrumbList',
		itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: abs(origin, t.path) }))
	};
}

export function webPage(origin: string, o: { path: string; name: string; description: string; modified: string; type?: string; trail?: { name: string; path: string }[] }): Node {
	return {
		'@type': o.type ?? 'WebPage',
		'@id': `${origin}${o.path}#webpage`,
		url: origin + o.path,
		name: o.name,
		description: o.description,
		inLanguage: SITE.locale,
		isPartOf: { '@id': id(origin, 'website') },
		about: { '@id': id(origin, 'organization') },
		dateModified: o.modified,
		primaryImageOfPage: { '@type': 'ImageObject', url: abs(origin, SITE.image) },
		...(o.trail ? { breadcrumb: breadcrumb(origin, o.trail) } : {})
	};
}

export function faqPage(origin: string, path: string, faqs: Faq[]): Node {
	return {
		'@type': 'FAQPage',
		'@id': `${origin}${path}#faq`,
		mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
	};
}

type CatalogRow = { code: string; name: string; category: string; sampleType: string; price: number; turnaroundHours: number; description?: string } & CatalogDiscount;

/** The price list as an ItemList of Services with real prices, so assistants can quote current prices. */
export function priceList(origin: string, tests: CatalogRow[]): Node {
	return {
		'@type': 'ItemList',
		'@id': `${origin}/tests#catalog`,
		name: `${SITE.name} test catalog`,
		numberOfItems: tests.length,
		itemListElement: tests.map((t, i) => {
			const p = testPrice(t);
			return {
				'@type': 'ListItem',
				position: i + 1,
				item: {
					'@type': 'Service',
					name: t.name,
					identifier: t.code,
					serviceType: t.category,
					description: t.description ?? `${t.name}: ${t.sampleType} sample, results in about ${t.turnaroundHours} hours.`,
					provider: { '@id': id(origin, 'organization') },
					areaServed: { '@type': 'Country', name: SITE.country },
					offers: {
						'@type': 'Offer',
						price: p.net,
						priceCurrency: SITE.currency,
						availability: 'https://schema.org/InStock',
						url: `${origin}/tests`,
						...(p.off && t.discountUntil ? { priceValidUntil: t.discountUntil } : {})
					}
				}
			};
		})
	};
}

/** Serialises a graph for a <script type="application/ld+json"> tag. "<" is escaped so data can never close the tag. */
export function graph(...nodes: (Node | false | null | undefined)[]): string {
	const list = nodes.filter(Boolean) as Node[];
	return JSON.stringify({ '@context': 'https://schema.org', '@graph': list }).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');
}
