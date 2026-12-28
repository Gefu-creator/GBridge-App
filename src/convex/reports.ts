import { v } from 'convex/values';
import { query } from './_generated/server';
import type { Doc } from './_generated/dataModel';
import { fullName, getSettings, isClinic, isLab, requireViewer } from './lib/server';

async function assemble(ctx: { db: any }, report: Doc<'reports'>) {
	const order: Doc<'orders'> | null = await ctx.db.get(report.orderId);
	const patient: Doc<'patients'> | null = await ctx.db.get(report.patientId);
	if (!order || !patient) return null;
	const clinic: Doc<'clinics'> | null = report.clinicId ? await ctx.db.get(report.clinicId) : null;
	const results: Doc<'results'>[] = await ctx.db
		.query('results')
		.withIndex('by_order', (q: any) => q.eq('orderId', order._id))
		.collect();
	const tests: (Doc<'tests'> | null)[] = await Promise.all(order.items.map((i) => ctx.db.get(i.testId)));
	const settings = await getSettings(ctx as any);
	return {
		report,
		lab: settings.labProfile,
		order: {
			_id: order._id,
			orderNo: order.orderNo,
			source: order.source,
			priority: order.priority,
			practitioner: order.practitioner,
			referringFacility: order.referringFacility,
			clinicalNotes: order.clinicalNotes,
			provisionalDiagnosis: order.provisionalDiagnosis,
			sampleId: order.sampleId,
			sampleCollectedAt: order.sampleCollectedAt,
			requestedAt: order._creationTime,
			items: order.items.map((i) => ({ testId: i.testId, code: i.code, name: i.name, category: i.category }))
		},
		patient: {
			name: fullName(patient),
			patientNo: patient.patientNo,
			gender: patient.gender,
			dob: patient.dob,
			phone: patient.phone
		},
		clinic: clinic ? { name: clinic.name, code: clinic.code, address: clinic.address, phone: clinic.phone } : null,
		results,
		tests: tests.filter(Boolean).map((t) => ({
			_id: t!._id,
			code: t!.code,
			name: t!.name,
			department: t!.department,
			sampleType: t!.sampleType,
			reportStyle: t!.reportStyle,
			parameters: t!.parameters
		}))
	};
}

/** Public: anyone holding the verification code can view / verify the certified report. */
export const byCode = query({
	args: { code: v.string() },
	handler: async (ctx, { code }) => {
		const report = await ctx.db
			.query('reports')
			.withIndex('by_code', (q) => q.eq('verificationCode', code.trim().toUpperCase()))
			.unique();
		if (!report) return null;
		return assemble(ctx, report);
	}
});

export const forOrder = query({
	args: { token: v.string(), orderId: v.id('orders') },
	handler: async (ctx, { token, orderId }) => {
		const viewer = await requireViewer(ctx, token);
		const report = await ctx.db
			.query('reports')
			.withIndex('by_order', (q) => q.eq('orderId', orderId))
			.unique();
		if (!report) return null;
		const ok =
			isLab(viewer) ||
			(isClinic(viewer) && report.clinicId === viewer.clinicId) ||
			viewer.patientId === report.patientId;
		return ok ? assemble(ctx, report) : null;
	}
});

export const list = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const viewer = await requireViewer(ctx, token);
		let rows: Doc<'reports'>[];
		if (isLab(viewer)) rows = await ctx.db.query('reports').order('desc').take(500);
		else if (isClinic(viewer))
			rows = await ctx.db.query('reports').withIndex('by_clinic', (q) => q.eq('clinicId', viewer.clinicId)).order('desc').collect();
		else if (viewer.patientId)
			rows = await ctx.db.query('reports').withIndex('by_patient', (q) => q.eq('patientId', viewer.patientId!)).order('desc').collect();
		else rows = [];
		return Promise.all(
			rows.map(async (r) => {
				const [order, patient] = await Promise.all([ctx.db.get(r.orderId), ctx.db.get(r.patientId)]);
				return {
					...r,
					orderNo: order?.orderNo,
					tests: order?.items.map((i) => i.name) ?? [],
					patientName: patient ? fullName(patient) : '—',
					patientNo: patient?.patientNo,
					practitioner: order?.practitioner?.fullName
				};
			})
		);
	}
});
