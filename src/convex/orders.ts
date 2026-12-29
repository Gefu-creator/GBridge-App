import { ConvexError, v } from 'convex/values';
import { mutation, query, type MutationCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { liveStatusCounts } from './lib/snapshots';
import { CERTIFIER_ROLES, COUNCILS, LAB_ROLES, type Role } from './lib/constants';
import { quote, type PricingRule } from './lib/pricing';
import { applyPayment, createOrRefreshInvoice, sendInvoiceNotices } from './lib/billing';
import {
	audit,
	canSeeOrder,
	fullName,
	getSettings,
	ids,
	isClinic,
	isLab,
	naira,
	notifyClinic,
	notifyLab,
	notifyPatient,
	queueMessage,
	randomCode,
	requireLab,
	requireRole,
	requireViewer,
	siteUrl,
	type Viewer
} from './lib/server';
import { discountTypeV, practitionerSnapshotV, resultValueV, sourceV } from './schema';

const overrideV = v.object({ type: discountTypeV, value: v.number() });

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export async function priceOrder(
	ctx: MutationCtx,
	testIds: Id<'tests'>[],
	clinicId: Id<'clinics'> | undefined,
	overrides?: { items?: { testId: Id<'tests'>; type: 'percent' | 'amount'; value: number }[]; order?: { type: 'percent' | 'amount'; value: number } | null }
) {
	if (!testIds.length) throw new ConvexError('Select at least one test.');
	const unique = [...new Set(testIds)];
	const tests = [];
	for (const id of unique) {
		const t = await ctx.db.get(id);
		if (!t || !t.active) throw new ConvexError('One of the selected tests is no longer available.');
		tests.push(t);
	}
	const rules: PricingRule[] = clinicId
		? (await ctx.db.query('discountRules').withIndex('by_clinic', (q) => q.eq('clinicId', clinicId)).collect()).map(
				(r) => ({ ...r, testId: r.testId as string | undefined })
			)
		: [];
	const itemOverrides: Record<string, { type: 'percent' | 'amount'; value: number }> = {};
	for (const o of overrides?.items ?? []) itemOverrides[o.testId] = { type: o.type, value: o.value };
	const q = quote(
		tests.map((t) => ({ ...t, testId: t._id })),
		rules,
		{ items: itemOverrides, order: overrides?.order ?? null }
	);
	return {
		items: q.items.map((i) => ({
			testId: i.testId as Id<'tests'>,
			code: i.code,
			name: i.name,
			category: i.category,
			price: i.price,
			discountType: i.discountType,
			discountValue: i.discountValue,
			discountAmount: i.discountAmount,
			discountSource: i.discountSource,
			net: i.net
		})),
		subtotal: q.subtotal,
		itemDiscountTotal: q.itemDiscountTotal,
		orderDiscountType: q.orderDiscountType,
		orderDiscountValue: q.orderDiscountValue,
		orderDiscountAmount: q.orderDiscountAmount,
		total: q.total
	};
}

export const step = (status: string, by: Viewer | string, note?: string) => ({
	at: Date.now(),
	status,
	by: typeof by === 'string' ? by : by.name,
	note
});

async function loadOrder(ctx: MutationCtx, id: Id<'orders'>) {
	const order = await ctx.db.get(id);
	if (!order) throw new ConvexError('Request not found.');
	return order;
}

function assertStatus(order: Doc<'orders'>, allowed: Doc<'orders'>['status'][], action: string) {
	if (!allowed.includes(order.status))
		throw new ConvexError(`Cannot ${action} while the request is "${order.status.replace(/_/g, ' ')}".`);
}

export async function decorateOrder<T extends Pick<Doc<'orders'>, 'patientId' | 'clinicId' | 'referringFacility' | 'source'>>(ctx: { db: any }, o: T) {
	const patient: Doc<'patients'> | null = await ctx.db.get(o.patientId);
	const clinic: Doc<'clinics'> | null = o.clinicId ? await ctx.db.get(o.clinicId) : null;
	return {
		...o,
		patientName: patient ? fullName(patient) : '—',
		patientNo: patient?.patientNo ?? '',
		patientEmail: patient?.email,
		patientPhone: patient?.phone,
		clinicName: clinic?.name ?? o.referringFacility ?? (o.source === 'walk_in' ? 'Walk-in' : o.source === 'hospital' ? 'GBridge General Hospital' : '—'),
		clinicCode: clinic?.code
	};
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export const list = query({
	args: {
		token: v.string(),
		status: v.optional(v.string()),
		clinicId: v.optional(v.id('clinics')),
		source: v.optional(v.string()),
		limit: v.optional(v.number())
	},
	handler: async (ctx, { token, status, clinicId, source, limit }) => {
		const viewer = await requireViewer(ctx, token);
		// Lists show the newest requests; older ones are reached by search or the patient/clinic pages.
		const cap = Math.min(Math.max(limit ?? 300, 1), 500);
		const scan = source || status === 'active' ? cap * 3 : cap;
		let rows: Doc<'orders'>[];
		if (isLab(viewer)) {
			if (clinicId) rows = await ctx.db.query('orders').withIndex('by_clinic', (q) => q.eq('clinicId', clinicId)).order('desc').take(scan);
			else if (status && status !== 'active')
				rows = await ctx.db.query('orders').withIndex('by_status', (q) => q.eq('status', status as Doc<'orders'>['status'])).order('desc').take(scan);
			else rows = await ctx.db.query('orders').order('desc').take(scan);
		} else if (isClinic(viewer)) {
			rows = await ctx.db.query('orders').withIndex('by_clinic', (q) => q.eq('clinicId', viewer.clinicId)).order('desc').take(scan);
		} else if (viewer.patientId) {
			rows = await ctx.db.query('orders').withIndex('by_patient', (q) => q.eq('patientId', viewer.patientId!)).order('desc').take(scan);
		} else rows = [];
		if (status === 'active') rows = rows.filter((o) => !['delivered', 'cancelled', 'rejected'].includes(o.status));
		else if (status) rows = rows.filter((o) => o.status === status);
		if (source) rows = rows.filter((o) => o.source === source);
		// The step-by-step timeline is only needed on the request page (orders.get), so lists leave it out.
		return Promise.all(rows.slice(0, cap).map(async ({ timeline: _timeline, ...o }) => decorateOrder(ctx, o)));
	}
});

export const get = query({
	args: { token: v.string(), id: v.id('orders') },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireViewer(ctx, token);
		const order = await ctx.db.get(id);
		if (!order || !canSeeOrder(viewer, order)) throw new ConvexError('Request not found.');
		const [patient, clinic, invoice, results, report] = await Promise.all([
			ctx.db.get(order.patientId),
			order.clinicId ? ctx.db.get(order.clinicId) : null,
			order.invoiceId ? ctx.db.get(order.invoiceId) : null,
			ctx.db.query('results').withIndex('by_order', (q) => q.eq('orderId', id)).collect(),
			order.reportId ? ctx.db.get(order.reportId) : null
		]);
		const payments = invoice
			? await ctx.db.query('payments').withIndex('by_invoice', (q) => q.eq('invoiceId', invoice._id)).collect()
			: [];
		const tests = await Promise.all(order.items.map((i) => ctx.db.get(i.testId)));
		const messages = isLab(viewer)
			? await ctx.db.query('messages').withIndex('by_order', (q) => q.eq('orderId', id)).order('desc').collect()
			: [];
		const encounter = isLab(viewer)
			? (await ctx.db.query('encounters').withIndex('by_patient', (q) => q.eq('patientId', order.patientId)).order('desc').collect()).find(
					(e) => e.orderId === id
				) ?? null
			: null;
		// Results are only released to clinics/patients once certified.
		const released = isLab(viewer) || ['certified', 'delivered'].includes(order.status);
		const settings = await getSettings(ctx);
		return {
			order: await decorateOrder(ctx, order),
			patient,
			clinic: clinic ? { _id: clinic._id, name: clinic.name, code: clinic.code, email: clinic.email, phone: clinic.phone, address: clinic.address, billingMode: clinic.billingMode } : null,
			invoice,
			payments,
			results: released ? results : [],
			report,
			tests: tests.filter(Boolean) as Doc<'tests'>[],
			messages,
			encounter,
			lab: settings.labProfile,
			requirePayment: settings.billing.requirePaymentBeforeProcessing
		};
	}
});

/** Lab worklist counts for the sidebar badges & overview. */
export const counts = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const viewer = await requireViewer(ctx, token);
		// Open work only, through the status index: finished requests are never re-read for a badge.
		if (isLab(viewer)) return await liveStatusCounts(ctx);
		if (isClinic(viewer) && viewer.clinicId) return await liveStatusCounts(ctx, viewer.clinicId);
		return {} as Record<string, number>;
	}
});

/* ------------------------------------------------------------------ */
/* Create                                                              */
/* ------------------------------------------------------------------ */

export const create = mutation({
	args: {
		token: v.string(),
		patientId: v.id('patients'),
		testIds: v.array(v.id('tests')),
		source: v.optional(sourceV),
		clinicId: v.optional(v.id('clinics')),
		referringFacility: v.optional(v.string()),
		practitionerId: v.optional(v.id('practitioners')),
		practitioner: v.optional(practitionerSnapshotV),
		savePractitioner: v.optional(v.boolean()),
		priority: v.union(v.literal('routine'), v.literal('urgent'), v.literal('stat')),
		clinicalNotes: v.optional(v.string()),
		provisionalDiagnosis: v.optional(v.string()),
		itemOverrides: v.optional(v.array(v.object({ testId: v.id('tests'), type: discountTypeV, value: v.number() }))),
		orderOverride: v.optional(overrideV),
		autoConfirm: v.optional(v.boolean()),
		encounterId: v.optional(v.id('encounters'))
	},
	handler: async (ctx, args) => {
		const viewer = await requireViewer(ctx, args.token);
		const patient = await ctx.db.get(args.patientId);
		if (!patient) throw new ConvexError('Patient not found.');

		let source = args.source ?? patient.source;
		let clinicId = args.clinicId;
		let referringFacility = args.referringFacility;
		if (isClinic(viewer)) {
			const clinic = await ctx.db.get(viewer.clinicId!);
			if (!clinic || clinic.status !== 'active') throw new ConvexError('Your partner account is not active.');
			if (patient.clinicId !== viewer.clinicId) throw new ConvexError('This patient is not registered under your clinic.');
			source = 'partner';
			clinicId = viewer.clinicId;
			referringFacility = undefined;
		} else if (isLab(viewer)) {
			if (source === 'partner') {
				clinicId = clinicId ?? patient.clinicId;
				if (!clinicId) throw new ConvexError('Select the referring partner clinic.');
			} else clinicId = undefined;
			if (source === 'manual_referral') {
				referringFacility = referringFacility?.trim() || patient.referringFacility;
				if (!referringFacility) throw new ConvexError('Enter the referring facility.');
			}
		} else throw new ConvexError('Not allowed.');

		// Requesting practitioner — required for any referral.
		let practitioner = args.practitioner;
		if (args.practitionerId) {
			const p = await ctx.db.get(args.practitionerId);
			if (!p || p.clinicId !== clinicId) throw new ConvexError('Select a practitioner from your clinic.');
			practitioner = {
				practitionerId: p._id,
				fullName: p.fullName,
				role: p.role,
				council: p.council,
				licenseNo: p.licenseNo,
				phone: p.phone,
				email: p.email,
				specialty: p.specialty
			};
		}
		if (source !== 'walk_in') {
			if (!practitioner?.fullName?.trim() || !practitioner.licenseNo?.trim())
				throw new ConvexError('Enter the requesting doctor/nurse name and licence number.');
			if (practitioner.council && !(practitioner.council in COUNCILS))
				throw new ConvexError('Select a valid regulatory council for the practitioner.');
		}
		if (practitioner && args.savePractitioner && clinicId && !args.practitionerId) {
			practitioner.practitionerId = await ctx.db.insert('practitioners', {
				clinicId,
				fullName: practitioner.fullName,
				role: practitioner.role,
				council: practitioner.council ?? 'MDCN',
				licenseNo: practitioner.licenseNo,
				phone: practitioner.phone,
				email: practitioner.email,
				specialty: practitioner.specialty,
				active: true
			});
		}

		const labUser = isLab(viewer);
		const priced = await priceOrder(
			ctx,
			args.testIds,
			clinicId,
			labUser ? { items: args.itemOverrides, order: args.orderOverride ?? null } : undefined
		);
		const orderNo = await ids.order(ctx);
		const orderId = await ctx.db.insert('orders', {
			orderNo,
			patientId: patient._id,
			clinicId,
			source,
			referringFacility,
			practitioner,
			priority: args.priority,
			clinicalNotes: args.clinicalNotes,
			provisionalDiagnosis: args.provisionalDiagnosis,
			...priced,
			amountPaid: 0,
			status: 'requested',
			paymentStatus: 'unpaid',
			createdBy: viewer._id,
			createdByName: viewer.name,
			timeline: [step('requested', viewer, isClinic(viewer) ? 'Sent by partner clinic' : `Registered at GBridge (${source.replace('_', ' ')})`)]
		});
		if (args.encounterId) await ctx.db.patch(args.encounterId, { orderId });
		await audit(ctx, viewer, 'create_order', 'orders', orderId, orderNo);

		if (isClinic(viewer)) {
			await notifyLab(
				ctx,
				{
					title: `${args.priority === 'stat' ? '🔴 STAT ' : ''}New partner request`,
					body: `${orderNo} · ${fullName(patient)} · ${priced.items.length} test(s) from ${(await ctx.db.get(clinicId!))?.name}`,
					kind: 'order',
					link: `/lab/orders/${orderId}`
				},
				['super_admin', 'lab_admin', 'receptionist']
			);
		}
		if (labUser && args.autoConfirm) await confirmInternal(ctx, viewer, orderId);
		return { orderId, orderNo };
	}
});

/* ------------------------------------------------------------------ */
/* Confirmation & pricing                                              */
/* ------------------------------------------------------------------ */

async function confirmInternal(ctx: MutationCtx, viewer: Viewer, id: Id<'orders'>, note?: string) {
	const order = await loadOrder(ctx, id);
	assertStatus(order, ['requested'], 'confirm');
	await ctx.db.patch(id, { status: 'confirmed', timeline: [...order.timeline, step('confirmed', viewer, note)] });
	const fresh = (await ctx.db.get(id))!;
	const invoice = await createOrRefreshInvoice(ctx, fresh);
	await sendInvoiceNotices(ctx, (await ctx.db.get(id))!, invoice);
	await audit(ctx, viewer, 'confirm_order', 'orders', id, `${order.orderNo} ${naira(order.total)}`);
}

export const reprice = mutation({
	args: {
		token: v.string(),
		id: v.id('orders'),
		testIds: v.array(v.id('tests')),
		itemOverrides: v.array(v.object({ testId: v.id('tests'), type: discountTypeV, value: v.number() })),
		orderOverride: v.optional(overrideV)
	},
	handler: async (ctx, { token, id, testIds, itemOverrides, orderOverride }) => {
		const viewer = await requireRole(ctx, token, ['super_admin', 'lab_admin', 'receptionist', 'accountant']);
		const order = await loadOrder(ctx, id);
		assertStatus(order, ['requested', 'confirmed'], 'change pricing');
		if (order.paymentStatus === 'paid') throw new ConvexError('This request is already fully paid.');
		const priced = await priceOrder(ctx, testIds, order.clinicId, { items: itemOverrides, order: orderOverride ?? null });
		await ctx.db.patch(id, {
			...priced,
			timeline: [...order.timeline, step('repriced', viewer, `New total ${naira(priced.total)}`)]
		});
		if (order.invoiceId) await createOrRefreshInvoice(ctx, (await ctx.db.get(id))!);
		await audit(ctx, viewer, 'reprice_order', 'orders', id, naira(priced.total));
	}
});

export const confirm = mutation({
	args: { token: v.string(), id: v.id('orders'), note: v.optional(v.string()) },
	handler: async (ctx, { token, id, note }) => {
		const viewer = await requireRole(ctx, token, ['super_admin', 'lab_admin', 'receptionist', 'accountant']);
		await confirmInternal(ctx, viewer, id, note);
	}
});

export const resendInvoice = mutation({
	args: { token: v.string(), id: v.id('orders') },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireLab(ctx, token);
		const order = await loadOrder(ctx, id);
		if (!order.invoiceId) throw new ConvexError('Confirm the request to generate an invoice first.');
		const invoice = (await ctx.db.get(order.invoiceId))!;
		await sendInvoiceNotices(ctx, order, invoice);
		await audit(ctx, viewer, 'resend_invoice', 'invoices', invoice._id);
	}
});

export const recordPayment = mutation({
	args: {
		token: v.string(),
		id: v.id('orders'),
		amount: v.number(),
		method: v.string(),
		reference: v.optional(v.string())
	},
	handler: async (ctx, { token, id, amount, method, reference }) => {
		const viewer = await requireRole(ctx, token, ['super_admin', 'lab_admin', 'receptionist', 'accountant']);
		const order = await loadOrder(ctx, id);
		if (!order.invoiceId) throw new ConvexError('Confirm the request to generate an invoice first.');
		const res = await applyPayment(ctx, {
			invoiceId: order.invoiceId,
			amount,
			method,
			reference: reference?.trim() || `FD-${Date.now().toString(36).toUpperCase()}-${randomCode(4)}`,
			channel: 'front_desk',
			recordedBy: viewer.name
		});
		await audit(ctx, viewer, 'record_payment', 'invoices', order.invoiceId, `${naira(amount)} ${method}`);
		return res.invoice.status;
	}
});

/* ------------------------------------------------------------------ */
/* Status workflow                                                     */
/* ------------------------------------------------------------------ */

export const reject = mutation({
	args: { token: v.string(), id: v.id('orders'), reason: v.string() },
	handler: async (ctx, { token, id, reason }) => {
		const viewer = await requireLab(ctx, token);
		const order = await loadOrder(ctx, id);
		assertStatus(order, ['requested', 'confirmed', 'sample_collected'], 'reject');
		if (!reason.trim()) throw new ConvexError('Give a reason so the clinic can act on it.');
		await ctx.db.patch(id, { status: 'rejected', rejectionReason: reason, timeline: [...order.timeline, step('rejected', viewer, reason)] });
		if (order.invoiceId) {
			const inv = await ctx.db.get(order.invoiceId);
			if (inv && inv.amountPaid === 0) await ctx.db.patch(inv._id, { status: 'void' });
		}
		await notifyClinic(ctx, order.clinicId, { title: 'Request rejected', body: `${order.orderNo}: ${reason}`, kind: 'order', link: `/clinic/requests/${id}` });
		await audit(ctx, viewer, 'reject_order', 'orders', id, reason);
	}
});

export const cancel = mutation({
	args: { token: v.string(), id: v.id('orders'), reason: v.optional(v.string()) },
	handler: async (ctx, { token, id, reason }) => {
		const viewer = await requireViewer(ctx, token);
		const order = await loadOrder(ctx, id);
		if (!canSeeOrder(viewer, order) || viewer.role === 'patient') throw new ConvexError('Not allowed.');
		assertStatus(order, isClinic(viewer) ? ['requested'] : ['requested', 'confirmed'], 'cancel');
		if (order.amountPaid > 0) throw new ConvexError('A payment has been received. Process a refund before cancelling.');
		await ctx.db.patch(id, { status: 'cancelled', timeline: [...order.timeline, step('cancelled', viewer, reason)] });
		if (order.invoiceId) await ctx.db.patch(order.invoiceId, { status: 'void' });
		if (isClinic(viewer))
			await notifyLab(ctx, { title: 'Request cancelled by clinic', body: `${order.orderNo}${reason ? `: ${reason}` : ''}`, kind: 'order', link: `/lab/orders/${id}` }, ['super_admin', 'lab_admin', 'receptionist']);
		else await notifyClinic(ctx, order.clinicId, { title: 'Request cancelled', body: `${order.orderNo}${reason ? `: ${reason}` : ''}`, kind: 'order', link: `/clinic/requests/${id}` });
		await audit(ctx, viewer, 'cancel_order', 'orders', id, reason);
	}
});

export const collectSample = mutation({
	args: { token: v.string(), id: v.id('orders'), sampleId: v.optional(v.string()), override: v.optional(v.boolean()) },
	handler: async (ctx, { token, id, sampleId, override }) => {
		const viewer = await requireLab(ctx, token);
		const order = await loadOrder(ctx, id);
		assertStatus(order, ['confirmed'], 'collect a sample');
		const settings = await getSettings(ctx);
		const settled = ['paid', 'waived', 'billed_to_clinic', 'hospital_bill'].includes(order.paymentStatus);
		if (settings.billing.requirePaymentBeforeProcessing && !settled && order.priority !== 'stat' && !override)
			throw new ConvexError('Payment is outstanding. Record payment first, or tick "proceed without payment" (managers only).');
		if (override && !settled && !['super_admin', 'lab_admin'].includes(viewer.role))
			throw new ConvexError('Only a lab manager can proceed before payment.');
		const sid = sampleId?.trim() || `S-${order.orderNo.slice(-4)}-${randomCode(4, '0123456789')}`;
		await ctx.db.patch(id, {
			status: 'sample_collected',
			sampleId: sid,
			sampleCollectedAt: Date.now(),
			sampleCollectedBy: viewer.name,
			timeline: [...order.timeline, step('sample_collected', viewer, `Sample ID ${sid}${override && !settled ? ' · proceeded before payment' : ''}`)]
		});
		await notifyClinic(ctx, order.clinicId, { title: 'Sample collected', body: `${order.orderNo} is now in the laboratory.`, kind: 'order', link: `/clinic/requests/${id}` });
		await audit(ctx, viewer, 'collect_sample', 'orders', id, sid);
	}
});

export const startProcessing = mutation({
	args: { token: v.string(), id: v.id('orders') },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireLab(ctx, token);
		const order = await loadOrder(ctx, id);
		assertStatus(order, ['sample_collected'], 'start processing');
		await ctx.db.patch(id, { status: 'processing', timeline: [...order.timeline, step('processing', viewer)] });
		await audit(ctx, viewer, 'start_processing', 'orders', id);
	}
});

export const saveResult = mutation({
	args: {
		token: v.string(),
		orderId: v.id('orders'),
		testId: v.id('tests'),
		values: v.array(resultValueV),
		narrative: v.optional(v.string()),
		comment: v.optional(v.string()),
		method: v.optional(v.string())
	},
	handler: async (ctx, { token, orderId, testId, ...data }) => {
		const viewer = await requireRole(ctx, token, LAB_ROLES.filter((r) => r !== 'receptionist' && r !== 'accountant') as Role[]);
		const order = await loadOrder(ctx, orderId);
		assertStatus(order, ['sample_collected', 'processing', 'awaiting_certification'], 'enter results');
		const item = order.items.find((i) => i.testId === testId);
		if (!item) throw new ConvexError('That test is not part of this request.');
		const existing = (await ctx.db.query('results').withIndex('by_order', (q) => q.eq('orderId', orderId)).collect()).find((r) => r.testId === testId);
		const row = { ...data, enteredBy: viewer.name, enteredAt: Date.now() };
		if (existing) await ctx.db.patch(existing._id, row);
		else await ctx.db.insert('results', { orderId, testId, testCode: item.code, testName: item.name, ...row });
		const patch: Partial<Doc<'orders'>> = {};
		if (order.status === 'sample_collected') {
			patch.status = 'processing';
			patch.timeline = [...order.timeline, step('processing', viewer)];
		}
		if (order.status === 'awaiting_certification') {
			patch.timeline = [...order.timeline, step('result_amended', viewer, item.name)];
		}
		if (Object.keys(patch).length) await ctx.db.patch(orderId, patch);
		await audit(ctx, viewer, existing ? 'amend_result' : 'enter_result', 'results', orderId, item.code);
	}
});

export const submitForCertification = mutation({
	args: { token: v.string(), id: v.id('orders') },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireLab(ctx, token);
		const order = await loadOrder(ctx, id);
		assertStatus(order, ['processing', 'sample_collected'], 'submit for certification');
		const results = await ctx.db.query('results').withIndex('by_order', (q) => q.eq('orderId', id)).collect();
		const missing = order.items.filter((i) => !results.some((r) => r.testId === i.testId));
		if (missing.length) throw new ConvexError(`Enter results for: ${missing.map((m) => m.name).join(', ')}.`);
		await ctx.db.patch(id, { status: 'awaiting_certification', timeline: [...order.timeline, step('awaiting_certification', viewer)] });
		await notifyLab(ctx, { title: 'Ready for certification', body: `${order.orderNo} has complete results awaiting sign-off.`, kind: 'order', link: `/lab/orders/${id}` }, CERTIFIER_ROLES);
		await audit(ctx, viewer, 'submit_certification', 'orders', id);
	}
});

export const returnForCorrection = mutation({
	args: { token: v.string(), id: v.id('orders'), note: v.string() },
	handler: async (ctx, { token, id, note }) => {
		const viewer = await requireRole(ctx, token, CERTIFIER_ROLES);
		const order = await loadOrder(ctx, id);
		assertStatus(order, ['awaiting_certification'], 'return for correction');
		await ctx.db.patch(id, { status: 'processing', timeline: [...order.timeline, step('returned', viewer, note)] });
		await audit(ctx, viewer, 'return_order', 'orders', id, note);
	}
});

export const certify = mutation({
	args: { token: v.string(), id: v.id('orders'), summary: v.optional(v.string()), confirmDeclaration: v.boolean() },
	handler: async (ctx, { token, id, summary, confirmDeclaration }) => {
		const viewer = await requireRole(ctx, token, CERTIFIER_ROLES);
		if (!confirmDeclaration) throw new ConvexError('Confirm the professional declaration to certify.');
		if (!viewer.licenseNo) throw new ConvexError('Add your MLSCN/MDCN licence number to your profile before certifying reports.');
		const order = await loadOrder(ctx, id);
		assertStatus(order, ['awaiting_certification'], 'certify');
		const reportNo = await ids.report(ctx);
		const reportId = await ctx.db.insert('reports', {
			reportNo,
			orderId: id,
			patientId: order.patientId,
			clinicId: order.clinicId,
			verificationCode: randomCode(10),
			summary,
			certifiedBy: {
				userId: viewer._id,
				name: viewer.name,
				title: viewer.title ?? viewer.role,
				council: viewer.council,
				licenseNo: viewer.licenseNo
			},
			certifiedAt: Date.now(),
			deliveries: []
		});
		await ctx.db.patch(id, { status: 'certified', reportId, timeline: [...order.timeline, step('certified', viewer, `Report ${reportNo}`)] });
		await audit(ctx, viewer, 'certify_report', 'reports', reportId, reportNo);
		const settings = await getSettings(ctx);
		if (settings.delivery.autoDeliverOnCertify) await deliverInternal(ctx, viewer, id, ['portal', 'email', 'whatsapp']);
		return reportId;
	}
});

async function deliverInternal(ctx: MutationCtx, viewer: Viewer, id: Id<'orders'>, channels: string[]) {
	const order = await loadOrder(ctx, id);
	assertStatus(order, ['certified', 'delivered'], 'deliver results');
	const report = order.reportId ? await ctx.db.get(order.reportId) : null;
	if (!report) throw new ConvexError('Certify the report first.');
	const patient = (await ctx.db.get(order.patientId))!;
	const clinic = order.clinicId ? await ctx.db.get(order.clinicId) : null;
	const settings = await getSettings(ctx);
	const link = `${siteUrl()}/r/${report.verificationCode}`;
	const tests = order.items.map((i) => i.name).join(', ');
	const deliveries: Doc<'reports'>['deliveries'] = [...report.deliveries];
	const now = Date.now();

	const patientBody = `Hello ${patient.firstName}, your certified GBridge results for ${order.orderNo} (${tests}) are ready.\nView and download your PDF report securely with verification code ${report.verificationCode}.`;
	if (channels.includes('email') && settings.delivery.sendEmail) {
		if (patient.email) {
			await queueMessage(ctx, { channel: 'email', to: patient.email, subject: `Your results are ready — ${report.reportNo}`, body: patientBody, link, kind: 'report', orderId: id });
			deliveries.push({ channel: 'email', to: patient.email, at: now, status: 'queued' });
		}
		if (clinic) {
			await queueMessage(ctx, {
				channel: 'email',
				to: clinic.email,
				subject: `Results: ${fullName(patient)} — ${report.reportNo}`,
				body: `The certified report for ${fullName(patient)} (${patient.patientNo}) requested by ${order.practitioner?.fullName ?? 'your clinic'} is ready.\nTests: ${tests}.`,
				link: `${siteUrl()}/clinic/requests/${id}`,
				kind: 'report',
				orderId: id
			});
			deliveries.push({ channel: 'email', to: clinic.email, at: now, status: 'queued' });
		}
	}
	if (channels.includes('whatsapp') && settings.delivery.sendWhatsapp && patient.consentToMessaging) {
		const to = patient.whatsapp || patient.phone;
		await queueMessage(ctx, { channel: 'whatsapp', to, subject: 'GBridge results ready', body: patientBody, link, kind: 'report', orderId: id });
		deliveries.push({ channel: 'whatsapp', to, at: now, status: 'queued' });
	}
	if (channels.includes('portal')) {
		await notifyPatient(ctx, patient._id, { title: 'Results ready', body: `${report.reportNo} is available to download.`, kind: 'report', link: `/patient/reports/${id}` });
		await notifyClinic(ctx, order.clinicId, { title: 'Results ready', body: `${fullName(patient)} · ${report.reportNo}`, kind: 'report', link: `/clinic/requests/${id}` });
		deliveries.push({ channel: 'portal', to: clinic ? `${clinic.name} & patient dashboards` : 'Patient dashboard', at: now, status: 'delivered' });
	}
	await ctx.db.patch(report._id, { deliveries });
	await ctx.db.patch(id, {
		status: 'delivered',
		timeline: [...order.timeline, step('delivered', viewer, channels.join(', '))]
	});
	await audit(ctx, viewer, 'deliver_report', 'reports', report._id, channels.join(','));
}

export const deliver = mutation({
	args: { token: v.string(), id: v.id('orders'), channels: v.array(v.string()) },
	handler: async (ctx, { token, id, channels }) => {
		const viewer = await requireLab(ctx, token);
		if (!channels.length) throw new ConvexError('Choose at least one delivery channel.');
		await deliverInternal(ctx, viewer, id, channels);
	}
});
