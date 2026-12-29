import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';

/**
 * Lifetime figures for the lab dashboard and the partner-clinic list. Computing them needs every order,
 * invoice and payment, so it runs in a mutation at most once per STALE_MS (when a dashboard is opened)
 * and in the daily workflow, instead of inside live queries that every signed-in user re-runs on every write.
 */
export const LAB_KEY = 'lab';
export const STALE_MS = 5 * 60_000;
/** Order states that are open work. Counted live, through the status index, because the queue is small. */
export const LIVE_STATUSES = ['requested', 'confirmed', 'sample_collected', 'processing', 'awaiting_certification', 'certified'] as const;

const dayKey = (t: number) => new Date(t + 3_600_000).toISOString().slice(0, 10); // Lagos day (UTC+1)

export type ClinicStats = { orders: number; pending: number; completed: number; gross: number; discounts: number; billed: number; paid: number; lastOrderAt: number | null };
export type LabSnapshot = {
	status: Record<string, number>;
	days: { day: string; orders: number; revenue: number }[];
	topTests: { code: string; name: string; count: number; revenue: number }[];
	clinicVolume: { _id: Id<'clinics'>; name: string; code: string; orders: number; billed: number; discount: number }[];
	perClinic: Record<string, ClinicStats>;
	sources: Record<string, number>;
	revenueMonth: number;
	revenueTotal: number;
	outstanding: number;
	discountsGiven: number;
	activeClinics: number;
	pendingApplications: number;
	patients: number;
	activeTests: number;
	/** Message outbox totals by status (sent and simulated only grow). */
	messages: Record<string, number>;
};

export async function computeLabSnapshot(ctx: MutationCtx): Promise<LabSnapshot> {
	const [orders, invoices, payments, clinics, patients, tests, outbox] = await Promise.all([
		ctx.db.query('orders').collect(),
		ctx.db.query('invoices').collect(),
		ctx.db.query('payments').collect(),
		ctx.db.query('clinics').collect(),
		ctx.db.query('patients').collect(),
		ctx.db.query('tests').collect(),
		ctx.db.query('messages').collect()
	]);
	const messages: Record<string, number> = {};
	for (const m of outbox) messages[m.status] = (messages[m.status] ?? 0) + 1;
	const now = Date.now();
	const month = dayKey(now).slice(0, 7);
	const live = orders.filter((o) => o.status !== 'cancelled' && o.status !== 'rejected');
	const status: Record<string, number> = {};
	for (const o of orders) status[o.status] = (status[o.status] ?? 0) + 1;

	const days = [...Array(14)].map((_, i) => ({ day: dayKey(now - (13 - i) * 86_400_000), orders: 0, revenue: 0 }));
	const byDay = new Map(days.map((d) => [d.day, d]));
	for (const o of live) {
		const d = byDay.get(dayKey(o._creationTime));
		if (d) d.orders++;
	}
	let revenueMonth = 0;
	let revenueTotal = 0;
	for (const p of payments) {
		revenueTotal += p.amount;
		const k = dayKey(p._creationTime);
		if (k.startsWith(month)) revenueMonth += p.amount;
		const d = byDay.get(k);
		if (d) d.revenue += p.amount;
	}

	const testCount: Record<string, { name: string; count: number; revenue: number }> = {};
	const perClinic: Record<string, ClinicStats> = {};
	const sources: Record<string, number> = { partner: 0, manual_referral: 0, walk_in: 0 };
	let discountsGiven = 0;
	for (const o of orders) {
		if (o.clinicId) {
			const c = (perClinic[o.clinicId] ??= { orders: 0, pending: 0, completed: 0, gross: 0, discounts: 0, billed: 0, paid: 0, lastOrderAt: null });
			c.lastOrderAt = Math.max(c.lastOrderAt ?? 0, o._creationTime);
			if (o.status !== 'cancelled' && o.status !== 'rejected') {
				c.orders++;
				if (o.status === 'certified' || o.status === 'delivered') c.completed++;
				else c.pending++;
				c.gross += o.subtotal;
				c.discounts += o.itemDiscountTotal + o.orderDiscountAmount;
				c.billed += o.total;
				c.paid += o.amountPaid;
			}
		}
	}
	for (const o of live) {
		discountsGiven += o.itemDiscountTotal + o.orderDiscountAmount;
		sources[o.source] = (sources[o.source] ?? 0) + 1;
		for (const i of o.items) {
			testCount[i.code] ??= { name: i.name, count: 0, revenue: 0 };
			testCount[i.code].count++;
			testCount[i.code].revenue += i.net;
		}
	}
	const active = clinics.filter((c) => c.status === 'active');
	return {
		status,
		days,
		topTests: Object.entries(testCount)
			.map(([code, v]) => ({ code, ...v }))
			.sort((a, b) => b.count - a.count)
			.slice(0, 6),
		clinicVolume: active
			.map((c) => ({ _id: c._id, name: c.name, code: c.code, orders: perClinic[c._id]?.orders ?? 0, billed: perClinic[c._id]?.billed ?? 0, discount: perClinic[c._id]?.discounts ?? 0 }))
			.sort((a, b) => b.orders - a.orders)
			.slice(0, 6),
		perClinic,
		sources,
		revenueMonth,
		revenueTotal,
		outstanding: invoices.filter((i) => i.status !== 'void').reduce((s, i) => s + Math.max(0, i.total - i.amountPaid), 0),
		discountsGiven,
		activeClinics: active.length,
		pendingApplications: clinics.filter((c) => c.status === 'pending').length,
		patients: patients.length,
		activeTests: tests.filter((t) => t.active).length,
		messages
	};
}

export async function readSnapshot<T>(ctx: QueryCtx | MutationCtx, key: string): Promise<{ data: T; computedAt: number } | null> {
	const row = await ctx.db
		.query('snapshots')
		.withIndex('by_key', (q) => q.eq('key', key))
		.unique();
	return row ? { data: row.data as T, computedAt: row.computedAt } : null;
}

/** Recomputes the lab snapshot if it is older than `maxAgeMs`. Returns true when it recomputed. */
export async function refreshLabSnapshot(ctx: MutationCtx, maxAgeMs = STALE_MS) {
	const row = await ctx.db
		.query('snapshots')
		.withIndex('by_key', (q) => q.eq('key', LAB_KEY))
		.unique();
	if (row && Date.now() - row.computedAt < maxAgeMs) return false;
	const data = await computeLabSnapshot(ctx);
	if (row) await ctx.db.patch('snapshots', row._id, { data, computedAt: Date.now() });
	else await ctx.db.insert('snapshots', { key: LAB_KEY, data, computedAt: Date.now() });
	return true;
}

/** Live counts of open work, read through the status index (one small range per state). */
export async function liveStatusCounts(ctx: QueryCtx, clinicId?: Id<'clinics'>) {
	const counts: Record<string, number> = {};
	await Promise.all(
		LIVE_STATUSES.map(async (status) => {
			const rows: Doc<'orders'>[] = clinicId
				? await ctx.db
						.query('orders')
						.withIndex('by_clinic_status', (q) => q.eq('clinicId', clinicId).eq('status', status))
						.collect()
				: await ctx.db
						.query('orders')
						.withIndex('by_status', (q) => q.eq('status', status))
						.collect();
			if (rows.length) counts[status] = rows.length;
		})
	);
	return counts;
}
