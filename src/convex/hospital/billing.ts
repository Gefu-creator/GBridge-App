import { ConvexError, v } from 'convex/values';
import { mutation, query } from '../_generated/server';
import { H_ADMIN, H_BILLING } from '../lib/hospital';
import { audit, requireHospital } from '../lib/server';
import { addToBill, loadCover, patientBrief, refundDue, round, totals } from '../lib/hospitalServer';
import { billCategoryV, payerV } from '../schema';

export const bills = query({
	args: { token: v.string(), status: v.optional(v.string()), payer: v.optional(v.string()) },
	handler: async (ctx, { token, status, payer }) => {
		await requireHospital(ctx, token);
		let rows = status
			? await ctx.db.query('hospitalBills').withIndex('by_status', (q) => q.eq('status', status as 'open')).order('desc').collect()
			: await ctx.db.query('hospitalBills').order('desc').take(500);
		if (payer) rows = rows.filter((r) => r.payer === payer);
		return Promise.all(rows.map(async (b) => ({ ...b, ...(await patientBrief(ctx, b.patientId)) })));
	}
});

export const bill = query({
	args: { token: v.string(), id: v.id('hospitalBills') },
	handler: async (ctx, { token, id }) => {
		await requireHospital(ctx, token);
		const b = await ctx.db.get(id);
		if (!b) throw new ConvexError('Bill not found.');
		const cover = await loadCover(ctx, b.enrolmentId);
		const claim = b.claimId ? await ctx.db.get(b.claimId) : null;
		return {
			...b,
			...(await patientBrief(ctx, b.patientId)),
			cover: cover ? { enroleeNo: cover.enrolment.enroleeNo, hmo: cover.hmo.name, plan: cover.plan.name } : null,
			claim: claim ? { _id: claim._id, claimNo: claim.claimNo, status: claim.status } : null
		};
	}
});

/** Add tariff services or a custom charge to a bill (or start a new bill). */
export const addCharges = mutation({
	args: {
		token: v.string(),
		billId: v.optional(v.id('hospitalBills')),
		patientId: v.optional(v.id('patients')),
		payer: v.optional(payerV),
		enrolmentId: v.optional(v.id('enrolments')),
		services: v.optional(v.array(v.object({ serviceId: v.id('hospitalServices'), quantity: v.number() }))),
		custom: v.optional(v.object({ description: v.string(), category: billCategoryV, quantity: v.number(), unitPrice: v.number() }))
	},
	handler: async (ctx, args) => {
		const viewer = await requireHospital(ctx, args.token, [...H_BILLING, 'doctor', 'nurse']);
		const lines = [];
		for (const s of args.services ?? []) {
			const svc = await ctx.db.get(s.serviceId);
			if (!svc || !svc.active) throw new ConvexError('A selected service is no longer offered.');
			lines.push({ description: svc.name, category: svc.billCategory, quantity: Math.max(1, s.quantity), unitPrice: svc.price, ref: svc.code });
		}
		if (args.custom) {
			if (!args.custom.description.trim() || !(args.custom.unitPrice >= 0)) throw new ConvexError('Describe the charge and its price.');
			lines.push({ ...args.custom, description: args.custom.description.trim(), quantity: Math.max(1, args.custom.quantity) });
		}
		if (!lines.length) throw new ConvexError('Add at least one charge.');
		let info;
		if (args.billId) {
			const b = await ctx.db.get(args.billId);
			if (!b || b.status === 'void') throw new ConvexError('Bill not found.');
			if (b.claimId) throw new ConvexError('This bill has already been claimed from the HMO. Raise a new bill for extra charges.');
			info = { patientId: b.patientId, visitId: b.visitId, admissionId: b.admissionId, payer: b.payer, enrolmentId: b.enrolmentId };
		} else {
			if (!args.patientId) throw new ConvexError('Select the patient.');
			info = { patientId: args.patientId, payer: args.payer ?? 'self', enrolmentId: args.payer === 'self' ? undefined : args.enrolmentId };
		}
		const id = await addToBill(ctx, info, lines, args.billId);
		await audit(ctx, viewer, 'add_charges', 'hospitalBills', id ?? undefined, `${lines.length} line(s)`);
		return id;
	}
});

export const removeLine = mutation({
	args: { token: v.string(), id: v.id('hospitalBills'), index: v.number(), reason: v.string() },
	handler: async (ctx, { token, id, index, reason }) => {
		const viewer = await requireHospital(ctx, token, H_ADMIN);
		const b = await ctx.db.get(id);
		if (!b || b.status === 'void') throw new ConvexError('Bill not found.');
		if (b.claimId) throw new ConvexError('This bill has been claimed. Void the claim first.');
		if (!reason.trim()) throw new ConvexError('Give a reason for removing the charge.');
		const line = b.lines[index];
		if (!line) throw new ConvexError('Charge not found.');
		const lines = b.lines.filter((_, i) => i !== index);
		const next = totals(lines, b.amountPaid);
		await ctx.db.patch(id, { lines, ...next });
		const owed = refundDue({ ...b, ...next });
		await audit(ctx, viewer, 'remove_bill_line', 'hospitalBills', id, `${line.description}: ${reason}${owed ? ` (refund due ₦${owed})` : ''}`);
	}
});

export const pay = mutation({
	args: { token: v.string(), id: v.id('hospitalBills'), amount: v.number(), method: v.string(), reference: v.optional(v.string()) },
	handler: async (ctx, { token, id, amount, method, reference }) => {
		const viewer = await requireHospital(ctx, token, H_BILLING);
		const b = await ctx.db.get(id);
		if (!b || b.status === 'void') throw new ConvexError('Bill not found.');
		const balance = Math.max(0, round(b.patientTotal - b.amountPaid));
		if (!(amount > 0)) throw new ConvexError('Enter the amount received.');
		if (amount > balance + 0.009) throw new ConvexError(`The patient only owes ₦${balance.toLocaleString()} on this bill.`);
		const amountPaid = round(b.amountPaid + amount);
		const ref = reference?.trim() || `HRC-${Date.now().toString(36).toUpperCase()}`;
		await ctx.db.patch(id, {
			amountPaid,
			payments: [...b.payments, { at: Date.now(), amount, method, reference: ref, byName: viewer.name }],
			status: totals(b.lines, amountPaid).status
		});
		await audit(ctx, viewer, 'hospital_payment', 'hospitalBills', id, `${b.billNo} ₦${amount} ${method}`);
		return ref;
	}
});

/**
 * Record money handed back to the patient, e.g. after a charge is removed from a
 * paid bill. It is kept with the payments as a negative amount; no money moves
 * through this system.
 */
export const refund = mutation({
	args: { token: v.string(), id: v.id('hospitalBills'), amount: v.number(), method: v.string(), reason: v.string(), reference: v.optional(v.string()) },
	handler: async (ctx, { token, id, amount, method, reason, reference }) => {
		const viewer = await requireHospital(ctx, token, H_ADMIN);
		const b = await ctx.db.get(id);
		if (!b || b.status === 'void') throw new ConvexError('Bill not found.');
		if (!(amount > 0)) throw new ConvexError('Enter the amount returned.');
		if (amount > b.amountPaid + 0.009) throw new ConvexError(`Only ₦${b.amountPaid.toLocaleString()} has been paid on this bill.`);
		if (!reason.trim()) throw new ConvexError('Give a reason for the refund.');
		const amountPaid = Math.max(0, round(b.amountPaid - amount));
		const ref = reference?.trim() || `HRF-${Date.now().toString(36).toUpperCase()}`;
		await ctx.db.patch(id, {
			amountPaid,
			payments: [...b.payments, { at: Date.now(), amount: -amount, method, reference: ref, byName: viewer.name }],
			status: totals(b.lines, amountPaid).status
		});
		await audit(ctx, viewer, 'hospital_refund', 'hospitalBills', id, `${b.billNo} ₦${amount} ${method}: ${reason.trim()}`);
		return ref;
	}
});

export const voidBill = mutation({
	args: { token: v.string(), id: v.id('hospitalBills'), reason: v.string() },
	handler: async (ctx, { token, id, reason }) => {
		const viewer = await requireHospital(ctx, token, H_ADMIN);
		const b = await ctx.db.get(id);
		if (!b || b.status === 'void') throw new ConvexError('Bill not found.');
		if (b.amountPaid > 0) throw new ConvexError('Refund the payments before voiding this bill.');
		if (b.claimId) throw new ConvexError('This bill has been claimed from the HMO.');
		if (!reason.trim()) throw new ConvexError('Give a reason.');
		await ctx.db.patch(id, { status: 'void' });
		await audit(ctx, viewer, 'void_hospital_bill', 'hospitalBills', id, `${b.billNo}: ${reason}`);
	}
});

/* ------------------------------------------------------------------ */
/* Service tariff                                                      */
/* ------------------------------------------------------------------ */

export const services = query({
	args: { token: v.string(), includeInactive: v.optional(v.boolean()) },
	handler: async (ctx, { token, includeInactive }) => {
		await requireHospital(ctx, token);
		return (await ctx.db.query('hospitalServices').collect())
			.filter((s) => includeInactive || s.active)
			.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
	}
});

export const saveService = mutation({
	args: {
		token: v.string(),
		id: v.optional(v.id('hospitalServices')),
		code: v.string(),
		name: v.string(),
		category: v.string(),
		billCategory: billCategoryV,
		price: v.number(),
		nhisCovered: v.boolean(),
		nhisTariff: v.optional(v.number()),
		active: v.boolean()
	},
	handler: async (ctx, { token, id, ...s }) => {
		const viewer = await requireHospital(ctx, token, H_ADMIN);
		const code = s.code.trim().toUpperCase();
		if (!code || !s.name.trim()) throw new ConvexError('Enter a code and name.');
		if (s.price < 0) throw new ConvexError('Price cannot be negative.');
		const clash = await ctx.db.query('hospitalServices').withIndex('by_code', (q) => q.eq('code', code)).unique();
		if (clash && clash._id !== id) throw new ConvexError(`Code ${code} is already used by ${clash.name}.`);
		if (id) await ctx.db.patch(id, { ...s, code });
		else id = await ctx.db.insert('hospitalServices', { ...s, code });
		await audit(ctx, viewer, 'save_service', 'hospitalServices', id, `${code} ₦${s.price}`);
		return id;
	}
});
