/**
 * GBridge discount engine — pure functions shared by Convex and the UI so
 * the clinic sees exactly the same quote the lab will invoice.
 *
 * Each test has a list price and, optionally, a catalogue discount that
 * applies to everyone. For each test:
 *   1. a manual override set by GBridge at confirmation replaces everything;
 *   2. otherwise the clinic's most specific partner rule (test, then
 *      category, then "all tests") is compared with the catalogue discount,
 *      and whichever takes more off wins. They never stack.
 * Then an order-level ("combined tests") rule is applied on the
 * subtotal after item discounts, if its minimum thresholds are met.
 */

export type DiscountType = 'percent' | 'amount';

export interface PricingRule {
	_id?: string;
	scope: 'all' | 'category' | 'test' | 'order';
	category?: string;
	testId?: string;
	type: DiscountType;
	value: number;
	minSubtotal?: number;
	minTests?: number;
	validUntil?: string;
	label?: string;
	active: boolean;
}

export interface CatalogDiscount {
	discountType?: DiscountType;
	discountValue?: number;
	discountUntil?: string;
	discountLabel?: string;
}

export interface PricingTest extends CatalogDiscount {
	testId: string;
	code: string;
	name: string;
	category: string;
	price: number;
}

export interface ItemOverride {
	type: DiscountType;
	value: number;
}

export interface QuoteItem extends Omit<PricingTest, keyof CatalogDiscount> {
	discountType?: DiscountType;
	discountValue?: number;
	discountAmount: number;
	discountSource?: string;
	net: number;
}

export interface Quote {
	items: QuoteItem[];
	subtotal: number;
	itemDiscountTotal: number;
	orderDiscountType?: DiscountType;
	orderDiscountValue?: number;
	orderDiscountAmount: number;
	orderDiscountSource?: string;
	discountTotal: number;
	total: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function computeDiscount(base: number, type: DiscountType, value: number): number {
	if (!value || value < 0 || base <= 0) return 0;
	const raw = type === 'percent' ? (base * Math.min(value, 100)) / 100 : value;
	return round2(Math.min(raw, base));
}

function isLive(rule: PricingRule, today: string) {
	if (!rule.active) return false;
	if (rule.validUntil && rule.validUntil < today) return false;
	return true;
}

export function describeRule(rule: Pick<PricingRule, 'type' | 'value'>): string {
	return rule.type === 'percent'
		? `${rule.value}% off`
		: `₦${rule.value.toLocaleString('en-NG')} off`;
}

export const todayISO = () => new Date().toISOString().slice(0, 10);

/** What a catalogue test costs today: list price, amount off and what is payable. */
export function testPrice(test: { price: number } & CatalogDiscount, today: string = todayISO()) {
	const { price, discountType, discountValue, discountUntil, discountLabel } = test;
	const live = !!discountType && !!discountValue && (!discountUntil || discountUntil >= today);
	const off = live ? computeDiscount(price, discountType, discountValue) : 0;
	const badge = off ? describeRule({ type: discountType!, value: discountValue! }) : undefined;
	return { price, off, net: round2(price - off), badge, label: off ? discountLabel || 'GBridge offer' : undefined };
}

export function quote(
	tests: PricingTest[],
	rules: PricingRule[] = [],
	overrides: {
		items?: Record<string, ItemOverride | undefined>;
		order?: ItemOverride | null;
	} = {},
	today: string = todayISO()
): Quote {
	const live = rules.filter((r) => isLive(r, today));
	const items: QuoteItem[] = tests.map((t) => {
		const manual = overrides.items?.[t.testId];
		let rule: { type: DiscountType; value: number; source: string } | undefined;
		if (manual && manual.value > 0) {
			rule = { ...manual, source: 'GBridge adjustment' };
		} else {
			const byTest = live.find((r) => r.scope === 'test' && r.testId === t.testId);
			const byCat = live.find((r) => r.scope === 'category' && r.category === t.category);
			const byAll = live.find((r) => r.scope === 'all');
			const pick = byTest ?? byCat ?? byAll;
			if (pick)
				rule = {
					type: pick.type,
					value: pick.value,
					source:
						pick.label ||
						(pick.scope === 'test'
							? 'Test-specific partner rate'
							: pick.scope === 'category'
								? `${t.category} partner rate`
								: 'Partner rate (all tests)')
				};
		}
		let discountAmount = rule ? computeDiscount(t.price, rule.type, rule.value) : 0;
		const offer = testPrice(t, today);
		if (!(manual && manual.value > 0) && offer.off > discountAmount) {
			rule = { type: t.discountType!, value: t.discountValue!, source: offer.label! };
			discountAmount = offer.off;
		}
		return {
			testId: t.testId,
			code: t.code,
			name: t.name,
			category: t.category,
			price: t.price,
			discountType: rule?.type,
			discountValue: rule?.value,
			discountSource: rule?.source,
			discountAmount,
			net: round2(t.price - discountAmount)
		};
	});

	const subtotal = round2(items.reduce((s, i) => s + i.price, 0));
	const itemDiscountTotal = round2(items.reduce((s, i) => s + i.discountAmount, 0));
	const afterItems = round2(subtotal - itemDiscountTotal);

	let order: { type: DiscountType; value: number; source: string } | undefined;
	if (overrides.order && overrides.order.value > 0) {
		order = { ...overrides.order, source: 'GBridge adjustment (combined tests)' };
	} else {
		const candidates = live
			.filter((r) => r.scope === 'order')
			.filter((r) => (r.minSubtotal ?? 0) <= afterItems && (r.minTests ?? 0) <= items.length)
			.map((r) => ({ r, amt: computeDiscount(afterItems, r.type, r.value) }))
			.sort((a, b) => b.amt - a.amt);
		const best = candidates[0]?.r;
		if (best)
			order = {
				type: best.type,
				value: best.value,
				source: best.label || 'Combined tests discount'
			};
	}
	const orderDiscountAmount = order ? computeDiscount(afterItems, order.type, order.value) : 0;
	const discountTotal = round2(itemDiscountTotal + orderDiscountAmount);

	return {
		items,
		subtotal,
		itemDiscountTotal,
		orderDiscountType: order?.type,
		orderDiscountValue: order?.value,
		orderDiscountAmount,
		orderDiscountSource: order?.source,
		discountTotal,
		total: round2(subtotal - discountTotal)
	};
}

/** Flag a numeric or option result against its reference. */
export function flagValue(
	param: {
		kind: 'numeric' | 'option' | 'text';
		refLow?: number;
		refHigh?: number;
		normal?: string;
	},
	value: string
): string | undefined {
	if (value === undefined || value === null || String(value).trim() === '') return undefined;
	if (param.kind === 'numeric') {
		const n = Number(value);
		if (Number.isNaN(n)) return undefined;
		if (param.refLow !== undefined && n < param.refLow) return 'L';
		if (param.refHigh !== undefined && n > param.refHigh) return 'H';
		return 'N';
	}
	if (param.kind === 'option' && param.normal) {
		return value === param.normal ? 'N' : 'A';
	}
	return undefined;
}

export function refRangeText(param: {
	kind: string;
	refLow?: number;
	refHigh?: number;
	refText?: string;
	normal?: string;
}): string {
	if (param.refText) return param.refText;
	if (param.kind === 'numeric') {
		if (param.refLow !== undefined && param.refHigh !== undefined) return `${param.refLow} – ${param.refHigh}`;
		if (param.refLow !== undefined) return `≥ ${param.refLow}`;
		if (param.refHigh !== undefined) return `≤ ${param.refHigh}`;
	}
	if (param.normal) return param.normal;
	return '';
}
