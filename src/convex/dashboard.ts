import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { fullName, requireLab, requireViewer } from './lib/server';
import { LAB_KEY, liveStatusCounts, readSnapshot, refreshLabSnapshot, type LabSnapshot } from './lib/snapshots';

/**
 * Lab overview. Work-queue figures (awaiting confirmation, in the lab, awaiting certification, today's
 * requests, the latest requests) are live and read only open work. Lifetime figures come from the
 * snapshot in lib/snapshots.ts, which the page refreshes when it is more than five minutes old.
 */
export const lab = query({
	args: { token: v.string(), dayStart: v.optional(v.number()) },
	handler: async (ctx, { token, dayStart }) => {
		await requireLab(ctx, token);
		const since = dayStart ?? Date.now() - 86_400_000;
		const [snap, open, today, latest] = await Promise.all([
			readSnapshot<LabSnapshot>(ctx, LAB_KEY),
			liveStatusCounts(ctx),
			ctx.db
				.query('orders')
				.withIndex('by_creation_time', (q) => q.gte('_creationTime', since))
				.take(500),
			ctx.db.query('orders').order('desc').take(8)
		]);
		const s = snap?.data;
		// Open work is live; finished states (delivered, cancelled, rejected) only grow, so the snapshot is enough.
		const status: Record<string, number> = { ...open };
		for (const k of ['delivered', 'cancelled', 'rejected']) if (s?.status[k]) status[k] = s.status[k];

		const recent = await Promise.all(
			latest.map(async (o) => {
				const p = await ctx.db.get('patients', o.patientId);
				const c = o.clinicId ? await ctx.db.get('clinics', o.clinicId) : null;
				return {
					_id: o._id,
					orderNo: o.orderNo,
					status: o.status,
					paymentStatus: o.paymentStatus,
					priority: o.priority,
					total: o.total,
					createdAt: o._creationTime,
					patientName: p ? fullName(p) : '—',
					patientNo: p?.patientNo,
					clinicName: c?.name ?? o.referringFacility ?? 'Walk-in',
					tests: o.items.map((i) => i.name).join(', ')
				};
			})
		);

		return {
			computedAt: snap?.computedAt ?? null,
			kpis: {
				ordersToday: today.filter((o) => o.status !== 'cancelled' && o.status !== 'rejected').length,
				awaitingConfirmation: status.requested ?? 0,
				inLab: (status.sample_collected ?? 0) + (status.processing ?? 0),
				awaitingCertification: status.awaiting_certification ?? 0,
				completed: (status.certified ?? 0) + (status.delivered ?? 0),
				revenueMonth: s?.revenueMonth ?? 0,
				revenueTotal: s?.revenueTotal ?? 0,
				outstanding: s?.outstanding ?? 0,
				discountsGiven: s?.discountsGiven ?? 0,
				activeClinics: s?.activeClinics ?? 0,
				pendingApplications: s?.pendingApplications ?? 0,
				patients: s?.patients ?? 0,
				activeTests: s?.activeTests ?? 0
			},
			status,
			days: s?.days ?? [],
			topTests: s?.topTests ?? [],
			clinicVolume: s?.clinicVolume ?? [],
			sources: s?.sources ?? { partner: 0, manual_referral: 0, walk_in: 0 },
			recent
		};
	}
});

/** Called when the lab overview or clinic list opens: recomputes lifetime figures if they are stale. */
export const refreshLab = mutation({
	args: { token: v.string(), force: v.optional(v.boolean()) },
	handler: async (ctx, { token, force }) => {
		await requireLab(ctx, token);
		// "Refresh now" still waits at least a minute between full recomputations.
		return await refreshLabSnapshot(ctx, force ? 60_000 : undefined);
	}
});

export const patient = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const viewer = await requireViewer(ctx, token);
		if (!viewer.patientId) return null;
		const p = await ctx.db.get('patients', viewer.patientId);
		if (!p) return null;
		const [orders, invoices, reports] = await Promise.all([
			ctx.db.query('orders').withIndex('by_patient', (q) => q.eq('patientId', p._id)).order('desc').take(500),
			ctx.db.query('invoices').withIndex('by_patient', (q) => q.eq('patientId', p._id)).order('desc').take(500),
			ctx.db.query('reports').withIndex('by_patient', (q) => q.eq('patientId', p._id)).order('desc').take(500)
		]);
		const clinic = p.clinicId ? await ctx.db.get('clinics', p.clinicId) : null;
		return {
			patient: { ...p, name: fullName(p), clinicName: clinic?.name ?? p.referringFacility },
			orders: orders.slice(0, 8).map(({ timeline: _t, ...o }) => o),
			stats: {
				tests: orders.reduce((s, o) => s + o.items.length, 0),
				inProgress: orders.filter((o) => !['delivered', 'certified', 'cancelled', 'rejected'].includes(o.status)).length,
				reports: reports.length,
				outstanding: invoices.filter((i) => i.billTo === 'patient' && i.status !== 'void').reduce((s, i) => s + (i.total - i.amountPaid), 0),
				saved: orders.reduce((s, o) => s + o.itemDiscountTotal + o.orderDiscountAmount, 0)
			},
			unpaid: invoices.filter((i) => i.billTo === 'patient' && (i.status === 'unpaid' || i.status === 'partial'))
		};
	}
});
