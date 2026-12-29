import { naira } from '#lib/utils/format.ts';
import { testPrice } from '#convex/lib/pricing.ts';
import type { PublicTest } from './catalog';

/** Plain-text response helper for robots.txt, llms.txt and friends. */
export const text = (body: string, type = 'text/plain', cache = 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400') =>
	new Response(body, { headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': cache, 'x-content-type-options': 'nosniff' } });

export const turnaround = (h: number) => (h < 24 ? `${h} hours` : `${Math.round(h / 24)} day${h >= 48 ? 's' : ''}`);

/** One catalogue line, with the offer spelled out so an assistant can quote what a patient actually pays. */
export function testLine(t: PublicTest) {
	const p = testPrice(t);
	const price = p.off ? `${naira(p.net)} (offer: ${p.badge}${t.discountUntil ? ` until ${t.discountUntil}` : ''}; list price ${naira(p.price)})` : naira(p.price);
	return `- ${t.name} (${t.code}): ${price}; ${t.sampleType} sample; results in ${turnaround(t.turnaroundHours)}${t.preparation ? `; preparation: ${t.preparation}` : ''}`;
}
