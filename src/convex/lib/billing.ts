import { ConvexError } from 'convex/values';
import type { MutationCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import {
	fullName,
	getSettings,
	ids,
	naira,
	notifyClinic,
	notifyLab,
	notifyPatient,
	queueMessage,
	randomToken,
	siteUrl
} from './server';

export async function createOrRefreshInvoice(ctx: MutationCtx, order: Doc<'orders'>) {
	const settings = await getSettings(ctx);
	const clinic = order.clinicId ? await ctx.db.get(order.clinicId) : null;
	const billTo = clinic?.billingMode === 'clinic_postpaid' ? 'clinic' : 'patient';
	const discount = order.itemDiscountTotal + order.orderDiscountAmount;
	const due = new Date(Date.now() + settings.billing.invoiceDueDays * 86_400_000).toISOString().slice(0, 10);
	if (order.invoiceId) {
		const inv = await ctx.db.get(order.invoiceId);
		if (inv) {
			if (inv.amountPaid > 0 && inv.total !== order.total && inv.amountPaid > order.total)
				throw new ConvexError('The new total is below what has already been paid. Issue a refund first.');
			const status = inv.amountPaid >= order.total ? 'paid' : inv.amountPaid > 0 ? 'partial' : 'unpaid';
			await ctx.db.patch(inv._id, { subtotal: order.subtotal, discount, total: order.total, status, billTo });
			return (await ctx.db.get(inv._id))!;
		}
	}
	const invoiceId = await ctx.db.insert('invoices', {
		invoiceNo: await ids.invoice(ctx),
		orderId: order._id,
		patientId: order.patientId,
		clinicId: order.clinicId,
		billTo,
		subtotal: order.subtotal,
		discount,
		total: order.total,
		amountPaid: 0,
		status: order.total <= 0 ? 'paid' : 'unpaid',
		payToken: randomToken(20),
		dueDate: due
	});
	await ctx.db.patch(order._id, {
		invoiceId,
		paymentStatus: order.total <= 0 ? 'waived' : billTo === 'clinic' ? 'billed_to_clinic' : 'unpaid'
	});
	return (await ctx.db.get(invoiceId))!;
}

export async function sendInvoiceNotices(ctx: MutationCtx, order: Doc<'orders'>, invoice: Doc<'invoices'>) {
	const patient = await ctx.db.get(order.patientId);
	const clinic = order.clinicId ? await ctx.db.get(order.clinicId) : null;
	if (!patient) return;
	const link = `${siteUrl()}/pay/${invoice.payToken}`;
	const tests = order.items.map((i) => i.name).join(', ');
	const savings = order.itemDiscountTotal + order.orderDiscountAmount;
	const body = [
		`Hello ${patient.firstName}, your test request ${order.orderNo} has been confirmed by GBridge Diagnostic Centers.`,
		`Tests: ${tests}.`,
		`${invoice.billTo === 'clinic' ? 'Request value' : 'Amount due'}: ${naira(invoice.total)}${savings > 0 ? ` (you saved ${naira(savings)}${clinic ? ` through ${clinic.name}` : ''})` : ''}.`,
		invoice.billTo === 'clinic'
			? `This invoice is billed to ${clinic?.name}. No payment is required from you.`
			: `Invoice ${invoice.invoiceNo}. Pay securely online with the link below or at our front desk.`
	].join('\n');
	if (patient.email)
		await queueMessage(ctx, {
			channel: 'email',
			to: patient.email,
			subject: `Invoice ${invoice.invoiceNo} — ${order.orderNo}`,
			body,
			link: invoice.billTo === 'patient' ? link : undefined,
			kind: 'invoice',
			orderId: order._id
		});
	if (patient.consentToMessaging && (patient.whatsapp || patient.phone))
		await queueMessage(ctx, {
			channel: 'whatsapp',
			to: patient.whatsapp || patient.phone,
			subject: `GBridge invoice ${invoice.invoiceNo}`,
			body,
			link: invoice.billTo === 'patient' ? link : undefined,
			kind: 'invoice',
			orderId: order._id
		});
	if (clinic) {
		await queueMessage(ctx, {
			channel: 'email',
			to: clinic.email,
			subject: `Request ${order.orderNo} confirmed for ${fullName(patient)}`,
			body: `GBridge confirmed the request for ${fullName(patient)}.\nGross: ${naira(order.subtotal)} · Partner discount: ${naira(savings)} · Payable: ${naira(order.total)}.`,
			link: `${siteUrl()}/clinic/requests/${order._id}`,
			kind: 'invoice',
			orderId: order._id
		});
		await notifyClinic(ctx, clinic._id, {
			title: 'Request confirmed',
			body: `${order.orderNo} for ${fullName(patient)} confirmed · ${naira(order.total)} payable (saved ${naira(savings)}).`,
			kind: 'order',
			link: `/clinic/requests/${order._id}`
		});
	}
	await notifyPatient(ctx, patient._id, {
		title: 'Invoice ready',
		body: `Invoice ${invoice.invoiceNo} for ${naira(invoice.total)} is ready.`,
		kind: 'invoice',
		link: `/patient/billing`
	});
}

export async function applyPayment(
	ctx: MutationCtx,
	input: {
		invoiceId: Id<'invoices'>;
		amount: number;
		method: string;
		reference: string;
		channel: 'in_app' | 'payment_link' | 'front_desk';
		recordedBy?: string;
		gateway?: string;
	}
) {
	const invoice = await ctx.db.get(input.invoiceId);
	if (!invoice) throw new ConvexError('Invoice not found.');
	if (invoice.status === 'void') throw new ConvexError('This invoice has been voided.');
	const dupe = await ctx.db
		.query('payments')
		.withIndex('by_reference', (q) => q.eq('reference', input.reference))
		.first();
	if (dupe) return { invoice, duplicate: true };
	const balance = Math.round((invoice.total - invoice.amountPaid) * 100) / 100;
	if (balance <= 0) throw new ConvexError('This invoice is already fully paid.');
	if (input.amount <= 0) throw new ConvexError('Enter an amount greater than zero.');
	const amount = Math.min(input.amount, balance);
	await ctx.db.insert('payments', {
		invoiceId: invoice._id,
		orderId: invoice.orderId,
		amount,
		method: input.method,
		reference: input.reference,
		channel: input.channel,
		status: 'success',
		recordedBy: input.recordedBy,
		gateway: input.gateway
	});
	const amountPaid = Math.round((invoice.amountPaid + amount) * 100) / 100;
	const paid = amountPaid >= invoice.total;
	await ctx.db.patch(invoice._id, {
		amountPaid,
		status: paid ? 'paid' : 'partial',
		paidAt: paid ? Date.now() : undefined
	});
	const order = (await ctx.db.get(invoice.orderId))!;
	await ctx.db.patch(order._id, {
		amountPaid,
		paymentStatus: paid ? 'paid' : 'partial',
		timeline: [
			...order.timeline,
			{
				at: Date.now(),
				status: paid ? 'payment_received' : 'part_payment',
				by: input.recordedBy ?? 'Patient (online)',
				note: `${naira(amount)} via ${input.method} · ref ${input.reference}`
			}
		]
	});
	await paymentNotices(ctx, order, invoice, amount, paid, input.method);
	return { invoice: (await ctx.db.get(invoice._id))!, duplicate: false };
}

async function paymentNotices(
	ctx: MutationCtx,
	order: Doc<'orders'>,
	invoice: Doc<'invoices'>,
	amount: number,
	paid: boolean,
	method: string
) {
	const settings = await getSettings(ctx);
	const patient = await ctx.db.get(order.patientId);
	const clinic = order.clinicId ? await ctx.db.get(order.clinicId) : null;
	const who = patient ? fullName(patient) : 'Patient';
	const subject = `${paid ? 'Payment received' : 'Part payment received'} — ${invoice.invoiceNo}`;
	const body = `${naira(amount)} received via ${method} for ${order.orderNo} (${who}).\n${
		paid ? 'The invoice is now fully paid. Sample collection and testing can proceed.' : `Outstanding balance: ${naira(invoice.total - invoice.amountPaid - amount)}.`
	}`;
	if (patient?.email)
		await queueMessage(ctx, { channel: 'email', to: patient.email, subject, body, kind: 'payment', orderId: order._id });
	if (patient?.consentToMessaging && patient.whatsapp)
		await queueMessage(ctx, { channel: 'whatsapp', to: patient.whatsapp, subject, body, kind: 'payment', orderId: order._id });
	if (clinic)
		await queueMessage(ctx, { channel: 'email', to: clinic.email, subject, body, kind: 'payment', orderId: order._id });
	await queueMessage(ctx, {
		channel: 'email',
		to: settings.labProfile.notificationEmail,
		subject,
		body,
		link: `${siteUrl()}/lab/orders/${order._id}`,
		kind: 'payment',
		orderId: order._id
	});
	const note = { title: subject, body, kind: 'payment', link: `/lab/orders/${order._id}` };
	await notifyLab(ctx, note, ['super_admin', 'lab_admin', 'receptionist', 'accountant']);
	await notifyClinic(ctx, order.clinicId, { ...note, link: `/clinic/requests/${order._id}` });
	await notifyPatient(ctx, order.patientId, { ...note, link: `/patient/billing` });
}
