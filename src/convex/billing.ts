import { ConvexError, v } from 'convex/values';
import { action, internalMutation, internalQuery, mutation, query } from './_generated/server';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import { applyPayment } from './lib/billing';
import { fullName, getSettings, isClinic, isLab, randomCode, requireViewer, siteUrl, demoMode } from './lib/server';

/* ------------------------------------------------------------------ */
/* Invoices (role-scoped)                                              */
/* ------------------------------------------------------------------ */

export const invoices = query({
	args: { token: v.string(), status: v.optional(v.string()), clinicId: v.optional(v.id('clinics')) },
	handler: async (ctx, { token, status, clinicId }) => {
		const viewer = await requireViewer(ctx, token);
		let rows: Doc<'invoices'>[];
		if (isLab(viewer)) {
			rows = clinicId
				? await ctx.db.query('invoices').withIndex('by_clinic', (q) => q.eq('clinicId', clinicId)).order('desc').collect()
				: await ctx.db.query('invoices').order('desc').take(1000);
		} else if (isClinic(viewer)) {
			rows = await ctx.db.query('invoices').withIndex('by_clinic', (q) => q.eq('clinicId', viewer.clinicId)).order('desc').collect();
		} else if (viewer.patientId) {
			rows = await ctx.db.query('invoices').withIndex('by_patient', (q) => q.eq('patientId', viewer.patientId!)).order('desc').collect();
		} else rows = [];
		if (status) rows = rows.filter((r) => r.status === status);
		return Promise.all(
			rows.map(async (inv) => {
				const [patient, order, clinic] = await Promise.all([
					ctx.db.get(inv.patientId),
					ctx.db.get(inv.orderId),
					inv.clinicId ? ctx.db.get(inv.clinicId) : null
				]);
				return {
					...inv,
					patientName: patient ? fullName(patient) : '—',
					patientNo: patient?.patientNo,
					orderNo: order?.orderNo,
					tests: order?.items.map((i) => i.code).join(', '),
					clinicName: clinic?.name ?? order?.referringFacility ?? 'Walk-in'
				};
			})
		);
	}
});

export const payments = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const viewer = await requireViewer(ctx, token);
		if (!isLab(viewer)) throw new ConvexError('Not allowed.');
		const rows = await ctx.db.query('payments').order('desc').take(500);
		return Promise.all(
			rows.map(async (p) => {
				const inv = await ctx.db.get(p.invoiceId);
				const patient = inv ? await ctx.db.get(inv.patientId) : null;
				return { ...p, invoiceNo: inv?.invoiceNo, patientName: patient ? fullName(patient) : '—' };
			})
		);
	}
});

/* ------------------------------------------------------------------ */
/* Public payment link                                                 */
/* ------------------------------------------------------------------ */

export const publicInvoice = query({
	args: { payToken: v.string() },
	handler: async (ctx, { payToken }) => {
		const inv = await ctx.db.query('invoices').withIndex('by_token', (q) => q.eq('payToken', payToken)).unique();
		if (!inv) return null;
		const [order, patient] = await Promise.all([ctx.db.get(inv.orderId), ctx.db.get(inv.patientId)]);
		const clinic = inv.clinicId ? await ctx.db.get(inv.clinicId) : null;
		const settings = await getSettings(ctx);
		if (!order || !patient) return null;
		return {
			invoiceNo: inv.invoiceNo,
			status: inv.status,
			billTo: inv.billTo,
			subtotal: inv.subtotal,
			discount: inv.discount,
			total: inv.total,
			amountPaid: inv.amountPaid,
			dueDate: inv.dueDate,
			issuedAt: inv._creationTime,
			orderNo: order.orderNo,
			patientName: fullName(patient),
			patientNo: patient.patientNo,
			patientFirstName: patient.firstName,
			clinicName: clinic?.name,
			items: order.items.map((i) => ({
				code: i.code,
				name: i.name,
				price: i.price,
				discountAmount: i.discountAmount,
				net: i.net
			})),
			orderDiscountAmount: order.orderDiscountAmount,
			lab: settings.labProfile,
			bank: {
				bankName: settings.billing.bankName,
				accountName: settings.billing.accountName,
				accountNumber: settings.billing.accountNumber
			},
			gateway: process.env.PAYSTACK_SECRET_KEY ? 'paystack' : demoMode() ? 'test' : 'none'
		};
	}
});

export const getInvoiceByToken = internalQuery({
	args: { payToken: v.string() },
	handler: async (ctx, { payToken }) => {
		const inv = await ctx.db.query('invoices').withIndex('by_token', (q) => q.eq('payToken', payToken)).unique();
		if (!inv) return null;
		const patient = await ctx.db.get(inv.patientId);
		const clinic = inv.clinicId ? await ctx.db.get(inv.clinicId) : null;
		return { inv, email: (inv.billTo === 'clinic' ? clinic?.email : patient?.email) ?? patient?.email ?? null };
	}
});

export const recordGatewayPayment = internalMutation({
	args: {
		payToken: v.string(),
		amount: v.number(),
		reference: v.string(),
		gateway: v.string(),
		channel: v.union(v.literal('in_app'), v.literal('payment_link'))
	},
	handler: async (ctx, { payToken, amount, reference, gateway, channel }) => {
		const inv = await ctx.db.query('invoices').withIndex('by_token', (q) => q.eq('payToken', payToken)).unique();
		if (!inv) throw new ConvexError('Invoice not found.');
		const res = await applyPayment(ctx, {
			invoiceId: inv._id,
			amount,
			method: gateway === 'paystack' ? 'Paystack (Online)' : 'Test card (sandbox)',
			reference,
			channel,
			gateway
		});
		return res.invoice.status;
	}
});

/**
 * Sandbox payment so the whole pay → notify flow can be tested locally. Needs
 * DEMO_MODE, and is refused once a Paystack key is set.
 */
export const payTestMode = mutation({
	args: { payToken: v.string(), channel: v.union(v.literal('in_app'), v.literal('payment_link')) },
	handler: async (ctx, { payToken, channel }) => {
		if (process.env.PAYSTACK_SECRET_KEY) throw new ConvexError('Test payments are disabled when the live gateway is configured.');
		if (!demoMode()) throw new ConvexError('Online payment is not available yet. Please pay by bank transfer or at the front desk.');
		const inv = await ctx.db.query('invoices').withIndex('by_token', (q) => q.eq('payToken', payToken)).unique();
		if (!inv) throw new ConvexError('Invoice not found.');
		const res = await applyPayment(ctx, {
			invoiceId: inv._id,
			amount: inv.total - inv.amountPaid,
			method: 'Test card (sandbox)',
			reference: `TEST-${Date.now().toString(36).toUpperCase()}-${randomCode(5)}`,
			channel,
			gateway: 'test'
		});
		return res.invoice.status;
	}
});

/** Start a Paystack checkout and return the hosted authorization URL. */
export const startPaystack = action({
	args: { payToken: v.string(), channel: v.union(v.literal('in_app'), v.literal('payment_link')), returnUrl: v.optional(v.string()) },
	handler: async (ctx, { payToken, channel, returnUrl }): Promise<{ url: string; reference: string }> => {
		const secret = process.env.PAYSTACK_SECRET_KEY;
		if (!secret) throw new ConvexError('Online payment is not configured. Use test mode or pay at the front desk.');
		const found = await ctx.runQuery(internal.billing.getInvoiceByToken, { payToken });
		if (!found) throw new ConvexError('Invoice not found.');
		const balance = found.inv.total - found.inv.amountPaid;
		if (balance <= 0) throw new ConvexError('This invoice is already paid.');
		const reference = `GB-${found.inv.invoiceNo}-${Date.now().toString(36)}`.toUpperCase();
		const res = await fetch('https://api.paystack.co/transaction/initialize', {
			method: 'POST',
			headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
			body: JSON.stringify({
				email: found.email ?? 'payments@gbridgelab.com',
				amount: Math.round(balance * 100),
				currency: 'NGN',
				reference,
				callback_url: returnUrl ?? `${siteUrl()}/pay/${payToken}`,
				metadata: { payToken, channel, invoiceNo: found.inv.invoiceNo }
			})
		});
		const json = (await res.json()) as { status: boolean; message: string; data?: { authorization_url: string } };
		if (!json.status || !json.data) throw new ConvexError(`Paystack: ${json.message}`);
		return { url: json.data.authorization_url, reference };
	}
});

/** Verify a Paystack reference after redirect (the webhook also does this). */
export const verifyPaystack = action({
	args: { payToken: v.string(), reference: v.string() },
	handler: async (ctx, { payToken, reference }): Promise<string> => {
		const secret = process.env.PAYSTACK_SECRET_KEY;
		if (!secret) throw new ConvexError('Online payment is not configured.');
		const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
			headers: { Authorization: `Bearer ${secret}` }
		});
		const json = (await res.json()) as { status: boolean; data?: { status: string; amount: number; metadata?: { payToken?: string; channel?: string } } };
		if (!json.status || json.data?.status !== 'success') return 'pending';
		if (json.data.metadata?.payToken && json.data.metadata.payToken !== payToken) throw new ConvexError('Payment reference mismatch.');
		return await ctx.runMutation(internal.billing.recordGatewayPayment, {
			payToken,
			amount: json.data.amount / 100,
			reference,
			gateway: 'paystack',
			channel: json.data.metadata?.channel === 'in_app' ? 'in_app' : 'payment_link'
		});
	}
});

/** In-app: patient (or clinic) gets the pay token for one of their invoices. */
export const payTokenFor = query({
	args: { token: v.string(), invoiceId: v.id('invoices') },
	handler: async (ctx, { token, invoiceId }) => {
		const viewer = await requireViewer(ctx, token);
		const inv = await ctx.db.get(invoiceId);
		if (!inv) return null;
		const ok = isLab(viewer) || (isClinic(viewer) && inv.clinicId === viewer.clinicId) || viewer.patientId === inv.patientId;
		return ok ? inv.payToken : null;
	}
});
