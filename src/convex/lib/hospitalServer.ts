import { ConvexError } from 'convex/values';
import type { MutationCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import type { Ctx } from './server';
import type { BillCategory, Payer } from './hospital';
import { ids } from './server';

export type BillLineInput = { description: string; category: BillCategory; quantity: number; unitPrice: number; ref?: string };
export type BillContext = {
	patientId: Id<'patients'>;
	visitId?: Id<'visits'>;
	admissionId?: Id<'admissions'>;
	payer: Payer;
	enrolmentId?: Id<'enrolments'>;
};

export const round = (n: number) => Math.round(n * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);

/** Load an enrolment with its plan and insurer; optionally insist it is usable today. */
export async function loadCover(ctx: Ctx, enrolmentId: Id<'enrolments'> | undefined, requireActive = false) {
	if (!enrolmentId) return null;
	const enrolment = await ctx.db.get(enrolmentId);
	if (!enrolment) throw new ConvexError('Insurance enrolment not found.');
	const [plan, hmo] = await Promise.all([ctx.db.get(enrolment.planId), ctx.db.get(enrolment.hmoId)]);
	if (!plan || !hmo) throw new ConvexError('The insurance plan for this enrolee no longer exists.');
	const live = enrolment.status === 'active' && enrolment.validFrom <= today() && enrolment.validTo >= today();
	if (requireActive && !live)
		throw new ConvexError(
			`Enrolee ${enrolment.enroleeNo} is not eligible today (${enrolment.status}, valid ${enrolment.validFrom} to ${enrolment.validTo}). Register the visit as self-pay or update the enrolment.`
		);
	return { enrolment, plan, hmo, live };
}

/** Check payer/enrolment agree before a visit, admission or prescription is created. */
export async function assertPayer(ctx: Ctx, payer: Payer, enrolmentId: Id<'enrolments'> | undefined, patientId: Id<'patients'>) {
	if (payer === 'self' || payer === 'corporate') return null;
	if (!enrolmentId) throw new ConvexError('Select the patient’s NHIS / HMO enrolment, or choose self-pay.');
	const cover = await loadCover(ctx, enrolmentId, true);
	if (cover!.enrolment.patientId !== patientId) throw new ConvexError('That enrolment belongs to another patient.');
	return cover;
}

/** Split one charge between the insurer and the patient according to the plan. */
export function splitCover(plan: Doc<'insurancePlans'> | null, payer: Payer, category: BillCategory, amount: number) {
	if (payer === 'self' || payer === 'corporate' || !plan || category === 'other') return { covered: 0, patient: amount };
	if (!plan.coverage[category as keyof typeof plan.coverage]) return { covered: 0, patient: amount };
	const copay = category === 'drugs' ? plan.drugCopayPercent : category === 'consultation' ? plan.consultationCopayPercent : 0;
	const patient = round((amount * copay) / 100);
	return { covered: round(amount - patient), patient };
}

export function totals(lines: Doc<'hospitalBills'>['lines'], amountPaid: number) {
	const subtotal = round(lines.reduce((s, l) => s + l.amount, 0));
	const coveredTotal = round(lines.reduce((s, l) => s + l.covered, 0));
	const patientTotal = round(lines.reduce((s, l) => s + l.patient, 0));
	const status: Doc<'hospitalBills'>['status'] =
		amountPaid >= patientTotal - 0.009 ? 'paid' : amountPaid > 0 ? 'part_paid' : 'open';
	return { subtotal, coveredTotal, patientTotal, status };
}

/** What the hospital owes back: money taken beyond what the patient is now charged. */
export function refundDue(bill: Pick<Doc<'hospitalBills'>, 'amountPaid' | 'patientTotal' | 'status'>) {
	return bill.status === 'void' ? 0 : Math.max(0, round(bill.amountPaid - bill.patientTotal));
}

/**
 * Add charges to the patient's running bill for this admission or visit
 * (one open bill each), creating the bill if needed. Insurance cover is
 * worked out per line from the enrolee's plan.
 */
export async function addToBill(ctx: MutationCtx, info: BillContext, lines: BillLineInput[], billId?: Id<'hospitalBills'>) {
	if (!lines.length) return null;
	let bill: Doc<'hospitalBills'> | null = billId ? await ctx.db.get(billId) : null;
	// A claimed bill is frozen: its covered lines are already with the insurer.
	if (bill?.claimId) throw new ConvexError('This bill has already been claimed from the insurer. Raise a new bill for extra charges.');
	if (!bill && info.admissionId)
		bill = (await ctx.db.query('hospitalBills').withIndex('by_admission', (q) => q.eq('admissionId', info.admissionId)).collect()).find(
			(b) => b.status !== 'void' && !b.claimId
		) ?? null;
	if (!bill && info.visitId)
		bill = (await ctx.db.query('hospitalBills').withIndex('by_visit', (q) => q.eq('visitId', info.visitId)).collect()).find(
			(b) => b.status !== 'void' && !b.claimId
		) ?? null;

	const payer = bill?.payer ?? info.payer;
	const enrolmentId = bill?.enrolmentId ?? info.enrolmentId;
	const cover = await loadCover(ctx, enrolmentId);
	const now = Date.now();
	const priced = lines.map((l) => {
		const amount = round(l.quantity * l.unitPrice);
		const split = splitCover(cover?.plan ?? null, payer, l.category, amount);
		return { ...l, amount, ...split, at: now };
	});

	if (bill) {
		const all = [...bill.lines, ...priced];
		await ctx.db.patch(bill._id, { lines: all, ...totals(all, bill.amountPaid), admissionId: bill.admissionId ?? info.admissionId });
		return bill._id;
	}
	return ctx.db.insert('hospitalBills', {
		billNo: await ids.seq(ctx, 'HB', 'hospital_bill'),
		patientId: info.patientId,
		visitId: info.visitId,
		admissionId: info.admissionId,
		payer,
		enrolmentId,
		lines: priced,
		amountPaid: 0,
		payments: [],
		...totals(priced, 0)
	});
}

export async function serviceByCode(ctx: Ctx, code: string) {
	return ctx.db.query('hospitalServices').withIndex('by_code', (q) => q.eq('code', code)).unique();
}

/** Patient summary used across hospital lists. */
export async function patientBrief(ctx: Ctx, id: Id<'patients'>) {
	const p = await ctx.db.get(id);
	if (!p) return { patientName: '—', patientNo: '', patientPhone: '', patientGender: '', patientDob: '', patientEmail: undefined as string | undefined };
	return {
		patientName: [p.firstName, p.otherNames, p.lastName].filter(Boolean).join(' '),
		patientNo: p.patientNo,
		patientPhone: p.phone,
		patientGender: p.gender,
		patientDob: p.dob,
		patientEmail: p.email
	};
}

export const daysBetween = (from: number, to: number) => Math.max(1, Math.ceil((to - from) / 86_400_000));
