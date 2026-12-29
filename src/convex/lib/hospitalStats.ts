import type { MutationCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import type { Ctx } from './server';
import { CLAIM_NEXT, type ClaimStatus } from './hospital';

/**
 * Indexed reads for the hospital and NHIS dashboards. Each helper reads only
 * the rows it needs (open work, live cover) instead of whole tables, so the
 * screens keep working as claims, enrolees and bills pile up.
 */

/** Claims the insurer still owes money on. */
export const OUTSTANDING: ClaimStatus[] = ['submitted', 'vetted', 'queried', 'approved', 'part_paid'];
export const CLAIM_STATUSES = Object.keys(CLAIM_NEXT) as ClaimStatus[];

export const owed = (c: Doc<'claims'>) => (c.approvedAmount ?? c.amount) - c.paidAmount;

export async function outstandingClaims(ctx: Ctx, hmoId?: Id<'hmos'>) {
	const groups = await Promise.all(
		OUTSTANDING.map((status) =>
			hmoId
				? ctx.db.query('claims').withIndex('by_hmo_status', (q) => q.eq('hmoId', hmoId).eq('status', status)).collect()
				: ctx.db.query('claims').withIndex('by_status', (q) => q.eq('status', status)).collect()
		)
	);
	return groups.flat();
}

/** Enrolments with status "active" (optionally for one insurer). Callers still check the dates. */
export function activeEnrolments(ctx: Ctx, hmoId?: Id<'hmos'>) {
	return hmoId
		? ctx.db.query('enrolments').withIndex('by_hmo_status', (q) => q.eq('hmoId', hmoId).eq('status', 'active')).collect()
		: ctx.db.query('enrolments').withIndex('by_status_valid_to', (q) => q.eq('status', 'active')).collect();
}

/** Active enrolments whose cover has not ended by `fromDate` (and, if given, ends by `toDate`). */
export function liveEnrolments(ctx: Ctx, fromDate: string, toDate?: string) {
	return ctx.db
		.query('enrolments')
		.withIndex('by_status_valid_to', (q) => (toDate ? q.eq('status', 'active').gte('validTo', fromDate).lte('validTo', toDate) : q.eq('status', 'active').gte('validTo', fromDate)))
		.collect();
}

/** Insured bills not yet claimed, with something on them the insurer covers. */
export async function unclaimedInsuredBills(ctx: Ctx) {
	const groups = await Promise.all(
		(['nhis', 'hmo'] as const).map((payer) => ctx.db.query('hospitalBills').withIndex('by_claim_payer', (q) => q.eq('claimId', undefined).eq('payer', payer)).collect())
	);
	return groups
		.flat()
		.filter((b) => b.enrolmentId && b.status !== 'void' && b.coveredTotal > 0)
		.sort((a, b) => b._creationTime - a._creationTime);
}

/* ------------------------------------------------------------------ */
/* Claim totals per status                                             */
/* ------------------------------------------------------------------ */

type Totals = Record<ClaimStatus, { count: number; amount: number }>;
const empty = (): Totals => Object.fromEntries(CLAIM_STATUSES.map((s) => [s, { count: 0, amount: 0 }])) as Totals;

/**
 * Apply claim count and amount changes to the status totals, e.g. one claim
 * moving from submitted to vetted is [-1 submitted, +1 vetted]. Call AFTER the
 * claim write, in the same mutation. If the totals were never built (an older
 * deployment), they are built from the claims instead, which already include
 * this write.
 */
export async function recordClaimChange(ctx: MutationCtx, changes: { status: string; count: number; amount: number }[]) {
	if (!(await ctx.db.query('claimStats').first())) {
		await rebuildClaimStats(ctx);
		return;
	}
	for (const { status, count, amount } of changes) {
		const row = await ctx.db.query('claimStats').withIndex('by_status', (q) => q.eq('status', status)).unique();
		if (row) await ctx.db.patch(row._id, { count: row.count + count, amount: Math.round((row.amount + amount) * 100) / 100 });
		else await ctx.db.insert('claimStats', { status, count, amount });
	}
}

/** Totals worked out from the claims themselves. Reads every claim: only for rebuilds and old data. */
export async function computeClaimStats(ctx: Ctx): Promise<Totals> {
	const totals = empty();
	for await (const c of ctx.db.query('claims')) {
		totals[c.status].count += 1;
		totals[c.status].amount += c.amount;
	}
	return totals;
}

/** Replace the stored totals with fresh ones computed from the claims. */
export async function rebuildClaimStats(ctx: MutationCtx) {
	for (const row of await ctx.db.query('claimStats').collect()) await ctx.db.delete(row._id);
	const totals = await computeClaimStats(ctx);
	for (const status of CLAIM_STATUSES) await ctx.db.insert('claimStats', { status, ...totals[status] });
	return totals;
}

/**
 * Current totals per status. Falls back to counting the claims when the
 * stored totals have never been built (a deployment that predates them).
 */
export async function claimTotals(ctx: Ctx): Promise<Totals> {
	const rows = await ctx.db.query('claimStats').collect();
	if (!rows.length) return (await ctx.db.query('claims').first()) ? computeClaimStats(ctx) : empty();
	const totals = empty();
	for (const r of rows) if (r.status in totals) totals[r.status as ClaimStatus] = { count: r.count, amount: r.amount };
	return totals;
}
