import { v } from 'convex/values';
import { query } from './_generated/server';
import { fullName, requireLab, requireViewer } from './lib/server';

const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

export const lab = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireLab(ctx, token);
		const [orders, invoices, payments, clinics, patients, tests] = await Promise.all([
			ctx.db.query('orders').collect(),
			ctx.db.query('invoices').collect(),
			ctx.db.query('payments').collect(),
			ctx.db.query('clinics').collect(),
			ctx.db.query('patients').collect(),
			ctx.db.query('tests').collect()
		]);
		const today = dayKey(Date.now());
		const monthStart = new Date();
		monthStart.setDate(1);
		monthStart.setHours(0, 0, 0, 0);
		const live = orders.filter((o) => !['cancelled', 'rejected'].includes(o.status));
		const status: Record<string, number> = {};
		for (const o of orders) status[o.status] = (status[o.status] ?? 0) + 1;

		const days = [...Array(14)].map((_, i) => {
			const d = dayKey(Date.now() - (13 - i) * 86_400_000);
			const dayOrders = live.filter((o) => dayKey(o._creationTime) === d);
			return {
				day: d,
				orders: dayOrders.length,
				revenue: payments.filter((p) => dayKey(p._creationTime) === d).reduce((s, p) => s + p.amount, 0)
			};
		});

		const testCount: Record<string, { name: string; count: number; revenue: number }> = {};
		for (const o of live)
			for (const i of o.items) {
				testCount[i.code] ??= { name: i.name, count: 0, revenue: 0 };
				testCount[i.code].count++;
				testCount[i.code].revenue += i.net;
			}
		const clinicVolume = clinics
			.filter((c) => c.status === 'active')
			.map((c) => {
				const co = live.filter((o) => o.clinicId === c._id);
				return {
					_id: c._id,
					name: c.name,
					code: c.code,
					orders: co.length,
					billed: co.reduce((s, o) => s + o.total, 0),
					discount: co.reduce((s, o) => s + o.itemDiscountTotal + o.orderDiscountAmount, 0)
				};
			})
			.sort((a, b) => b.orders - a.orders)
			.slice(0, 6);

		const sources = { partner: 0, manual_referral: 0, walk_in: 0 } as Record<string, number>;
		for (const o of live) sources[o.source] = (sources[o.source] ?? 0) + 1;

		const recent = await Promise.all(
			orders
				.sort((a, b) => b._creationTime - a._creationTime)
				.slice(0, 8)
				.map(async (o) => {
					const p = await ctx.db.get(o.patientId);
					const c = o.clinicId ? await ctx.db.get(o.clinicId) : null;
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
			kpis: {
				ordersToday: live.filter((o) => dayKey(o._creationTime) === today).length,
				awaitingConfirmation: status.requested ?? 0,
				inLab: (status.sample_collected ?? 0) + (status.processing ?? 0),
				awaitingCertification: status.awaiting_certification ?? 0,
				completed: (status.certified ?? 0) + (status.delivered ?? 0),
				revenueMonth: payments.filter((p) => p._creationTime >= monthStart.getTime()).reduce((s, p) => s + p.amount, 0),
				revenueTotal: payments.reduce((s, p) => s + p.amount, 0),
				outstanding: invoices.filter((i) => i.status !== 'void').reduce((s, i) => s + (i.total - i.amountPaid), 0),
				discountsGiven: live.reduce((s, o) => s + o.itemDiscountTotal + o.orderDiscountAmount, 0),
				activeClinics: clinics.filter((c) => c.status === 'active').length,
				pendingApplications: clinics.filter((c) => c.status === 'pending').length,
				patients: patients.length,
				activeTests: tests.filter((t) => t.active).length
			},
			status,
			days,
			topTests: Object.entries(testCount)
				.map(([code, v]) => ({ code, ...v }))
				.sort((a, b) => b.count - a.count)
				.slice(0, 6),
			clinicVolume,
			sources,
			recent
		};
	}
});

export const patient = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const viewer = await requireViewer(ctx, token);
		if (!viewer.patientId) return null;
		const p = await ctx.db.get(viewer.patientId);
		if (!p) return null;
		const [orders, invoices, reports] = await Promise.all([
			ctx.db.query('orders').withIndex('by_patient', (q) => q.eq('patientId', p._id)).order('desc').collect(),
			ctx.db.query('invoices').withIndex('by_patient', (q) => q.eq('patientId', p._id)).order('desc').collect(),
			ctx.db.query('reports').withIndex('by_patient', (q) => q.eq('patientId', p._id)).order('desc').collect()
		]);
		const clinic = p.clinicId ? await ctx.db.get(p.clinicId) : null;
		return {
			patient: { ...p, name: fullName(p), clinicName: clinic?.name ?? p.referringFacility },
			orders: orders.slice(0, 8),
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
