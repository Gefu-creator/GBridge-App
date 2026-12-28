import { ConvexError, v } from 'convex/values';
import { mutation, query } from '../_generated/server';
import { HOSPITAL_NAME, H_CLINICAL } from '../lib/hospital';
import { audit, ids, notifyLab, requireHospital } from '../lib/server';
import { addToBill, assertPayer } from '../lib/hospitalServer';
import { decorateOrder, priceOrder, step } from '../orders';
import { payerV } from '../schema';

/** Lab requests raised by the hospital, with headline counts. */
export const list = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireHospital(ctx, token);
		const rows = await ctx.db.query('orders').withIndex('by_source', (q) => q.eq('source', 'hospital')).order('desc').take(500);
		const decorated = await Promise.all(rows.map((o) => decorateOrder(ctx, o)));
		return {
			rows: decorated.map((o) => ({ ...o, regular: !!(o.hospitalVisitId || o.admissionId) })),
			counts: {
				completed: rows.filter((o) => ['certified', 'delivered'].includes(o.status)).length,
				inProgress: rows.filter((o) => ['sample_collected', 'processing', 'awaiting_certification'].includes(o.status)).length,
				pending: rows.filter((o) => ['requested', 'confirmed'].includes(o.status)).length
			}
		};
	}
});

/**
 * Send a lab request from the hospital to the GBridge lab. It skips the
 * patient invoice: the tests are charged to the patient's hospital bill
 * (and to their insurer where covered).
 */
export const request = mutation({
	args: {
		token: v.string(),
		patientId: v.id('patients'),
		testIds: v.array(v.id('tests')),
		visitId: v.optional(v.id('visits')),
		admissionId: v.optional(v.id('admissions')),
		requestedById: v.optional(v.id('users')),
		visitingDoctor: v.optional(v.object({ fullName: v.string(), licenseNo: v.string(), phone: v.optional(v.string()) })),
		priority: v.union(v.literal('routine'), v.literal('urgent'), v.literal('stat')),
		notes: v.optional(v.string()),
		diagnosis: v.optional(v.string()),
		payer: v.optional(payerV),
		enrolmentId: v.optional(v.id('enrolments'))
	},
	handler: async (ctx, args) => {
		const viewer = await requireHospital(ctx, args.token, [...H_CLINICAL, 'records_officer']);
		const patient = await ctx.db.get(args.patientId);
		if (!patient) throw new ConvexError('Patient not found.');
		const parent = args.admissionId ? await ctx.db.get(args.admissionId) : args.visitId ? await ctx.db.get(args.visitId) : null;
		const payer = parent?.payer ?? args.payer ?? 'self';
		const enrolmentId = parent ? parent.enrolmentId : args.enrolmentId;
		if (!parent) await assertPayer(ctx, payer, enrolmentId, args.patientId);

		let practitioner;
		if (args.visitingDoctor) {
			if (!args.visitingDoctor.fullName.trim() || !args.visitingDoctor.licenseNo.trim()) throw new ConvexError('Enter the visiting doctor’s name and MDCN licence number.');
			practitioner = { fullName: args.visitingDoctor.fullName.trim(), role: 'Visiting Doctor', council: 'MDCN', licenseNo: args.visitingDoctor.licenseNo.trim(), phone: args.visitingDoctor.phone };
		} else {
			const doc = args.requestedById ? await ctx.db.get(args.requestedById) : viewer;
			if (!doc) throw new ConvexError('Select the requesting doctor.');
			practitioner = { fullName: doc.name, role: doc.title ?? 'Medical Officer', council: doc.council ?? 'MDCN', licenseNo: doc.licenseNo ?? 'Hospital staff', phone: doc.phone, email: doc.email, specialty: doc.specialty };
		}

		const priced = await priceOrder(ctx, args.testIds, undefined);
		const orderNo = await ids.order(ctx);
		const orderId = await ctx.db.insert('orders', {
			orderNo,
			patientId: patient._id,
			source: 'hospital',
			referringFacility: HOSPITAL_NAME,
			practitioner,
			hospitalVisitId: args.visitId,
			admissionId: args.admissionId,
			priority: args.priority,
			clinicalNotes: args.notes,
			provisionalDiagnosis: args.diagnosis,
			...priced,
			amountPaid: 0,
			status: 'confirmed',
			paymentStatus: 'hospital_bill',
			createdBy: viewer._id,
			createdByName: viewer.name,
			timeline: [step('requested', viewer, `Sent from ${HOSPITAL_NAME}`), step('confirmed', 'System', 'Charged to the hospital bill')]
		});
		await addToBill(
			ctx,
			{ patientId: patient._id, visitId: args.visitId, admissionId: args.admissionId, payer, enrolmentId },
			priced.items.map((i) => ({ description: `Lab: ${i.name}`, category: i.category.startsWith('Imaging') ? ('imaging' as const) : ('labs' as const), quantity: 1, unitPrice: i.net, ref: orderNo }))
		);
		if (args.visitId) {
			const visit = await ctx.db.get(args.visitId);
			if (visit && visit.status === 'in_consultation') await ctx.db.patch(args.visitId, { status: 'awaiting_results' });
		}
		await notifyLab(
			ctx,
			{ title: `${args.priority === 'stat' ? '🔴 STAT ' : ''}Hospital lab request`, body: `${orderNo} · ${patient.firstName} ${patient.lastName} · ${priced.items.length} test(s)`, kind: 'order', link: `/lab/orders/${orderId}` },
			['super_admin', 'lab_admin', 'receptionist', 'lab_scientist']
		);
		await audit(ctx, viewer, 'hospital_lab_request', 'orders', orderId, orderNo);
		return { orderId, orderNo };
	}
});
