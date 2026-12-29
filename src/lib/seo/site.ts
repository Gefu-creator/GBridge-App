/**
 * Single source of truth for how GBridge describes itself to search engines and AI assistants.
 * Everything here is a fact already stated on the public site. Do not add claims (addresses,
 * phone numbers, opening hours, accreditation numbers) that are not set up in the product.
 */
export const SITE = {
	name: 'GBridge Diagnostic Centers',
	short: 'GBridge',
	tagline: 'Precision diagnostics. Trusted results.',
	description:
		'GBridge Diagnostic Centers is a Nigerian diagnostic laboratory for partner clinics and walk-in patients: published test prices in naira, online requests and appointments, and certified results by WhatsApp, email and a verifiable PDF.',
	locale: 'en-NG',
	country: 'Nigeria',
	countryCode: 'NG',
	currency: 'NGN',
	image: '/og-image.png',
	logo: '/icons/icon-512.png'
} as const;

export type ChangeFreq = 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';

/** The only pages meant for search engines and AI crawlers. Everything else is private and sent noindex. */
export const PUBLIC_PAGES: { path: string; title: string; summary: string; priority: number; changefreq: ChangeFreq }[] = [
	{
		path: '/',
		title: 'GBridge Diagnostic Centers: home',
		summary: 'What GBridge does, how partner-clinic referrals work, and answers to common questions.',
		priority: 1,
		changefreq: 'weekly'
	},
	{
		path: '/tests',
		title: 'Test catalog and prices',
		summary: 'Every active laboratory test with its price in naira, sample type, turnaround time and current offers.',
		priority: 0.9,
		changefreq: 'daily'
	},
	{
		path: '/partner',
		title: 'Become a partner clinic',
		summary: 'How clinics and hospitals apply to refer patients, get negotiated discounts and receive results.',
		priority: 0.7,
		changefreq: 'monthly'
	},
	{
		path: '/verify',
		title: 'Verify a report or pay an invoice',
		summary: 'Check that a GBridge report is genuine with its code or QR, or settle an invoice online.',
		priority: 0.5,
		changefreq: 'monthly'
	}
];

export const INDEXABLE = new Set(PUBLIC_PAGES.map((p) => p.path));

/** Routes that hold patient, staff or financial data. Kept out of search and AI indexes. */
export const PRIVATE_PREFIXES = [
	'/admin',
	'/lab',
	'/patient',
	'/clinic',
	'/hospital',
	'/login',
	'/setup',
	'/setup-2fa',
	'/change-password',
	'/forgot-password',
	'/reset-password',
	'/pay',
	'/r/'
];

/** AI crawlers named explicitly so their access rules are unambiguous. */
export const AI_BOTS = [
	'GPTBot',
	'ChatGPT-User',
	'OAI-SearchBot',
	'ClaudeBot',
	'Claude-User',
	'Claude-SearchBot',
	'anthropic-ai',
	'PerplexityBot',
	'Perplexity-User',
	'Google-Extended',
	'Applebot-Extended',
	'cohere-ai',
	'YouBot',
	'DuckAssistBot',
	'CCBot'
];

/** True when this path is a public marketing page that may be indexed. */
export const isIndexable = (pathname: string) => INDEXABLE.has(pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname);

/** Build date, so unchanged pages report an honest lastmod. */
export const BUILD_DATE: string = typeof __BUILD_DATE__ === 'string' ? __BUILD_DATE__ : new Date().toISOString().slice(0, 10);
