import { ConvexError, v } from 'convex/values';
import { internalMutation, mutation, query } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { CLAIM_NEXT, H_CLINICAL, H_NHIS, HOSPITAL_NAME, type ClaimStatus } from '../lib/hospital';
import { audit, ids, notifyLab, randomCode, requireHospital } from '../lib/server';
import { loadCover, patientBrief } from '../lib/hospitalServer';
import {
	CLAIM_STATUSES,
	activeEnrolments,
	claimTotals,
	liveEnrolments,
	outstandingClaims,
	owed,
	rebuildClaimStats as rebuildTotals,
	recordClaimChange,
	unclaimedInsuredBills
} from '../lib/hospitalStats';

const today = () => new Date().toISOString().slice(0, 10);
const VISIT_DONE: string[] = ['completed', 'cancelled', 'admitted'];
const month = (t = Date.now()) => new Date(t).toISOString().slice(0, 7);

/* ------------------------------------------------------------------ */
/* Insurers (NHIA, state agencies, HMOs) and plans                     */
/* ------------------------------------------------------------------ */

export const hmos = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireHospital(ctx, token);
		const [hmos, plans] = await Promise.all([ctx.db.query('hmos').collect(), ctx.db.query('insurancePlans').collect()]);
		const rows = await Promise.all(
			hmos.map(async (h) => ({
				...h,
				plans: plans.filter((p) => p.hmoId === h._id),
				enrolees: (await activeEnrolments(ctx, h._id)).length,
				receivable: (await outstandingClaims(ctx, h._id)).reduce((s, c) => s + owed(c), 0)
			}))
		);
		return rows.sort((a, b) => a.name.localeCompare(b.name));
	}
});

export const saveHmo = mutation({
	args: {
		token: v.string(),
		id: v.optional(v.id('hmos')),
		code: v.string(),
		name: v.string(),
		type: v.string(),
		nhiaRegNo: v.optional(v.string()),
		email: v.optional(v.string()),
		phone: v.optional(v.string()),
		address: v.optional(v.string()),
		contactPerson: v.optional(v.string()),
		claimsEmail: v.optional(v.string()),
		paymentTermsDays: v.number(),
		active: v.boolean()
	},
	handler: async (ctx, { token, id, ...h }) => {
		const viewer = await requireHospital(ctx, token, H_NHIS);
		const code = h.code.trim().toUpperCase();
		if (!code || !h.name.trim()) throw new ConvexError('Enter the insurer code and name.');
		const clash = await ctx.db.query('hmos').withIndex('by_code', (q) => q.eq('code', code)).unique();
		if (clash && clash._id !== id) throw new ConvexError(`Code ${code} is already used by ${clash.name}.`);
		if (id) await ctx.db.patch(id, { ...h, code });
		else id = await ctx.db.insert('hmos', { ...h, code });
		await audit(ctx, viewer, 'save_hmo', 'hmos', id, h.name);
		return id;
	}
});

const coverageV = v.object({
	consultation: v.boolean(),
	drugs: v.boolean(),
	labs: v.boolean(),
	imaging: v.boolean(),
	inpatient: v.boolean(),
	procedure: v.boolean(),
	maternity: v.boolean()
});

export const savePlan = mutation({
	args: {
		token: v.string(),
		id: v.optional(v.id('insurancePlans')),
		hmoId: v.id('hmos'),
		name: v.string(),
		scheme: v.string(),
		capitationRate: v.number(),
		drugCopayPercent: v.number(),
		consultationCopayPercent: v.number(),
		coverage: coverageV,
		annualLimit: v.optional(v.number()),
		paRequiredAbove: v.number(),
		active: v.boolean()
	},
	handler: async (ctx, { token, id, ...p }) => {
		const viewer = await requireHospital(ctx, token, H_NHIS);
		if (!p.name.trim()) throw new ConvexError('Name the plan.');
		for (const n of [p.drugCopayPercent, p.consultationCopayPercent]) if (n < 0 || n > 100) throw new ConvexError('Co-payments are a percentage between 0 and 100.');
		if (id) await ctx.db.patch(id, p);
		else id = await ctx.db.insert('insurancePlans', p);
		await audit(ctx, viewer, 'save_plan', 'insurancePlans', id, p.name);
		return id;
	}
});

/* ------------------------------------------------------------------ */
/* Enrolees and eligibility                                            */
/* ------------------------------------------------------------------ */

async function decorateEnrolment(ctx: Parameters<typeof patientBrief>[0], e: Doc<'enrolments'>) {
	const [hmo, plan] = await Promise.all([ctx.db.get(e.hmoId), ctx.db.get(e.planId)]);
	const live = e.status === 'active' && e.validFrom <= today() && e.validTo >= today();
	return { ...e, hmoName: hmo?.name ?? '—', hmoCode: hmo?.code ?? '', planName: plan?.name ?? '—', scheme: plan?.scheme ?? '', live, ...(await patientBrief(ctx, e.patientId)) };
}

export const enrolees = query({
	args: { token: v.string(), hmoId: v.optional(v.id('hmos')) },
	handler: async (ctx, { token, hmoId }) => {
		await requireHospital(ctx, token);
		const rows = hmoId
			? await ctx.db.query('enrolments').withIndex('by_hmo', (q) => q.eq('hmoId', hmoId)).order('desc').take(1000)
			: await ctx.db.query('enrolments').order('desc').take(1000);
		return Promise.all(rows.map((e) => decorateEnrolment(ctx, e)));
	}
});

/** Enrolments for one patient (visit, admission and prescription forms). */
export const forPatient = query({
	args: { token: v.string(), patientId: v.id('patients') },
	handler: async (ctx, { token, patientId }) => {
		await requireHospital(ctx, token);
		const rows = await ctx.db.query('enrolments').withIndex('by_patient', (q) => q.eq('patientId', patientId)).collect();
		return Promise.all(rows.map((e) => decorateEnrolment(ctx, e)));
	}
});

/** Eligibility check by NHIS / HMO enrolee number. */
export const verify = query({
	args: { token: v.string(), enroleeNo: v.string() },
	handler: async (ctx, { token, enroleeNo }) => {
		await requireHospital(ctx, token);
		const no = enroleeNo.trim().toUpperCase();
		if (no.length < 3) return null;
		const e = await ctx.db.query('enrolments').withIndex('by_enrolee', (q) => q.eq('enroleeNo', no)).unique();
		if (!e) return { found: false as const, enroleeNo: no };
		const base = await decorateEnrolment(ctx, e);
		const plan = await ctx.db.get(e.planId);
		const dependants = e.membership === 'principal'
			? await Promise.all((await ctx.db.query('enrolments').withIndex('by_principal', (q) => q.eq('principalId', e._id)).collect()).map((d) => decorateEnrolment(ctx, d)))
			: [];
		const principal = e.principalId ? await ctx.db.get(e.principalId) : null;
		const year = new Date().getFullYear();
		const used = (await ctx.db.query('claims').withIndex('by_enrolment', (q) => q.eq('enrolmentId', e._id)).collect())
			.filter((c) => c.status !== 'rejected' && new Date(c.serviceDate).getFullYear() === year)
			.reduce((s, c) => s + (c.approvedAmount ?? c.amount), 0);
		const reasons = [];
		if (e.status !== 'active') reasons.push(`Enrolment is ${e.status}.`);
		if (e.validTo < today()) reasons.push(`Cover expired on ${e.validTo}.`);
		if (e.validFrom > today()) reasons.push(`Cover starts on ${e.validFrom}.`);
		if (e.primaryFacility !== HOSPITAL_NAME) reasons.push(`Primary facility is ${e.primaryFacility}; secondary care needs a referral code.`);
		if (plan?.annualLimit && used >= plan.annualLimit) reasons.push('Annual benefit limit has been used up.');
		return {
			found: true as const,
			...base,
			plan,
			principalNo: principal?.enroleeNo,
			dependants,
			usedThisYear: used,
			eligible: base.live && !(plan?.annualLimit && used >= plan.annualLimit),
			reasons
		};
	}
});

export const markVerified = mutation({
	args: { token: v.string(), id: v.id('enrolments') },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireHospital(ctx, token);
		await ctx.db.patch(id, { lastVerifiedAt: Date.now(), lastVerifiedBy: viewer.name });
		await audit(ctx, viewer, 'verify_enrolee', 'enrolments', id);
	}
});

export const enrol = mutation({
	args: {
		token: v.string(),
		id: v.optional(v.id('enrolments')),
		patientId: v.id('patients'),
		enroleeNo: v.string(),
		hmoId: v.id('hmos'),
		planId: v.id('insurancePlans'),
		membership: v.union(v.literal('principal'), v.literal('spouse'), v.literal('child'), v.literal('extra')),
		principalNo: v.optional(v.string()),
		employer: v.optional(v.string()),
		primaryFacility: v.string(),
		validFrom: v.string(),
		validTo: v.string(),
		status: v.union(v.literal('active'), v.literal('pending'), v.literal('suspended'), v.literal('expired'))
	},
	handler: async (ctx, { token, id, principalNo, ...e }) => {
		const viewer = await requireHospital(ctx, token, [...H_NHIS, 'records_officer']);
		const enroleeNo = e.enroleeNo.trim().toUpperCase();
		if (enroleeNo.length < 5) throw new ConvexError('Enter the full NHIS / HMO enrolee number.');
		if (e.validTo < e.validFrom) throw new ConvexError('Cover cannot end before it starts.');
		const plan = await ctx.db.get(e.planId);
		if (!plan || plan.hmoId !== e.hmoId) throw new ConvexError('Choose a plan offered by the selected insurer.');
		const clash = await ctx.db.query('enrolments').withIndex('by_enrolee', (q) => q.eq('enroleeNo', enroleeNo)).unique();
		if (clash && clash._id !== id) throw new ConvexError(`Enrolee number ${enroleeNo} is already registered to another patient.`);
		let principalId: Id<'enrolments'> | undefined;
		if (e.membership !== 'principal') {
			if (!principalNo?.trim()) throw new ConvexError('Enter the principal enrolee’s number for a dependant.');
			const p = await ctx.db.query('enrolments').withIndex('by_enrolee', (q) => q.eq('enroleeNo', principalNo.trim().toUpperCase())).unique();
			if (!p) throw new ConvexError('Principal enrolee not found. Register the principal first.');
			principalId = p._id;
		}
		const doc = { ...e, enroleeNo, principalId };
		if (id) await ctx.db.patch(id, doc);
		else id = await ctx.db.insert('enrolments', { ...doc, createdBy: viewer._id });
		await audit(ctx, viewer, 'save_enrolment', 'enrolments', id, enroleeNo);
		return id;
	}
});

/* ------------------------------------------------------------------ */
/* Pre-authorisation (PA codes)                                        */
/* ------------------------------------------------------------------ */

export const preauths = query({
	args: { token: v.string(), status: v.optional(v.string()) },
	handler: async (ctx, { token, status }) => {
		await requireHospital(ctx, token);
		const rows = status
			? await ctx.db.query('preauths').withIndex('by_status', (q) => q.eq('status', status as 'requested')).order('desc').take(500)
			: await ctx.db.query('preauths').order('desc').take(500);
		return Promise.all(
			rows.map(async (p) => {
				const [hmo, e] = await Promise.all([ctx.db.get(p.hmoId), ctx.db.get(p.enrolmentId)]);
				return { ...p, hmoName: hmo?.name ?? '—', enroleeNo: e?.enroleeNo ?? '', ...(await patientBrief(ctx, p.patientId)) };
			})
		);
	}
});

export const requestPA = mutation({
	args: {
		token: v.string(),
		enrolmentId: v.id('enrolments'),
		visitId: v.optional(v.id('visits')),
		admissionId: v.optional(v.id('admissions')),
		service: v.string(),
		diagnosis: v.string(),
		estimatedCost: v.number(),
		justification: v.optional(v.string())
	},
	handler: async (ctx, args) => {
		const viewer = await requireHospital(ctx, args.token, [...H_NHIS, ...H_CLINICAL]);
		const cover = await loadCover(ctx, args.enrolmentId, true);
		if (!args.service.trim() || !args.diagnosis.trim()) throw new ConvexError('Enter the service and diagnosis for the authorisation.');
		if (!(args.estimatedCost > 0)) throw new ConvexError('Enter the estimated cost.');
		const paNo = await ids.seq(ctx, 'PAR', 'preauth', 5);
		const id = await ctx.db.insert('preauths', {
			paNo,
			enrolmentId: args.enrolmentId,
			patientId: cover!.enrolment.patientId,
			hmoId: cover!.hmo._id,
			visitId: args.visitId,
			admissionId: args.admissionId,
			service: args.service.trim(),
			diagnosis: args.diagnosis.trim(),
			estimatedCost: args.estimatedCost,
			justification: args.justification,
			status: 'requested',
			requestedByName: viewer.name
		});
		await notifyLab(ctx, { title: 'Pre-authorisation needed', body: `${paNo} · ${cover!.hmo.name} · ${args.service}`, kind: 'nhis', link: '/hospital/nhis/preauth' }, ['nhis_officer', 'hospital_admin']);
		await audit(ctx, viewer, 'request_pa', 'preauths', id, paNo);
		return { id, paNo };
	}
});

/** Record the HMO's decision on a PA request (the code is issued by the HMO). */
export const decidePA = mutation({
	args: {
		token: v.string(),
		id: v.id('preauths'),
		approve: v.boolean(),
		code: v.optional(v.string()),
		approvedAmount: v.optional(v.number()),
		validDays: v.optional(v.number()),
		note: v.optional(v.string())
	},
	handler: async (ctx, { token, id, approve, code, approvedAmount, validDays, note }) => {
		const viewer = await requireHospital(ctx, token, H_NHIS);
		const pa = await ctx.db.get(id);
		if (!pa || pa.status !== 'requested') throw new ConvexError('This request has already been decided.');
		if (!approve && !note?.trim()) throw new ConvexError('Record the reason the HMO gave for denying it.');
		const hmo = await ctx.db.get(pa.hmoId);
		await ctx.db.patch(id, {
			status: approve ? 'approved' : 'denied',
			code: approve ? code?.trim() || `${hmo?.code ?? 'PA'}-${randomCode(6, '0123456789')}` : undefined,
			approvedAmount: approve ? (approvedAmount ?? pa.estimatedCost) : undefined,
			validUntil: approve ? Date.now() + (validDays ?? 7) * 86_400_000 : undefined,
			decisionNote: note,
			decidedByName: viewer.name,
			decidedAt: Date.now()
		});
		await audit(ctx, viewer, approve ? 'approve_pa' : 'deny_pa', 'preauths', id, pa.paNo);
	}
});

/** Approved, unexpired PA codes for an enrolee (admission form). */
export const usablePA = query({
	args: { token: v.string(), enrolmentId: v.id('enrolments') },
	handler: async (ctx, { token, enrolmentId }) => {
		await requireHospital(ctx, token);
		return (await ctx.db.query('preauths').withIndex('by_enrolment', (q) => q.eq('enrolmentId', enrolmentId)).collect()).filter(
			(p) => p.status === 'approved' && (p.validUntil ?? 0) > Date.now()
		);
	}
});

/* ------------------------------------------------------------------ */
/* Claims                                                              */
/* ------------------------------------------------------------------ */

export const claims = query({
	args: { token: v.string(), status: v.optional(v.string()), hmoId: v.optional(v.id('hmos')) },
	handler: async (ctx, { token, status, hmoId }) => {
		await requireHospital(ctx, token);
		const s = status as ClaimStatus | undefined;
		const rows =
			hmoId && s
				? await ctx.db.query('claims').withIndex('by_hmo_status', (q) => q.eq('hmoId', hmoId).eq('status', s)).order('desc').take(1000)
				: hmoId
					? await ctx.db.query('claims').withIndex('by_hmo', (q) => q.eq('hmoId', hmoId)).order('desc').take(1000)
					: s
						? await ctx.db.query('claims').withIndex('by_status', (q) => q.eq('status', s)).order('desc').take(1000)
						: await ctx.db.query('claims').order('desc').take(1000);
		const hmoNames = new Map((await ctx.db.query('hmos').collect()).map((h) => [h._id, h.name]));
		return Promise.all(
			rows.map(async (c) => ({ ...c, hmoName: hmoNames.get(c.hmoId) ?? '—', enroleeNo: (await ctx.db.get(c.enrolmentId))?.enroleeNo ?? '', ...(await patientBrief(ctx, c.patientId)) }))
		);
	}
});

/** Insured bills that have not been claimed yet. */
export const unclaimed = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireHospital(ctx, token);
		const bills = await unclaimedInsuredBills(ctx);
		return Promise.all(
			bills.map(async (b) => {
				const cover = await loadCover(ctx, b.enrolmentId);
				const admitted = b.admissionId ? (await ctx.db.get(b.admissionId))?.status === 'admitted' : false;
				const inVisit = !b.admissionId && b.visitId ? !VISIT_DONE.includes((await ctx.db.get(b.visitId))?.status ?? 'completed') : false;
				return { ...b, hmoName: cover?.hmo.name ?? '—', enroleeNo: cover?.enrolment.enroleeNo ?? '', stillAdmitted: admitted, stillInVisit: inVisit, ...(await patientBrief(ctx, b.patientId)) };
			})
		);
	}
});

export const createClaim = mutation({
	args: { token: v.string(), billId: v.id('hospitalBills') },
	handler: async (ctx, { token, billId }) => {
		const viewer = await requireHospital(ctx, token, H_NHIS);
		const b = await ctx.db.get(billId);
		if (!b || b.status === 'void') throw new ConvexError('Bill not found.');
		if (b.claimId) throw new ConvexError('A claim already exists for this bill.');
		if (!b.enrolmentId || b.coveredTotal <= 0) throw new ConvexError('Nothing on this bill is covered by insurance.');
		if (b.admissionId && (await ctx.db.get(b.admissionId))?.status === 'admitted')
			throw new ConvexError('Discharge the patient before claiming the admission.');
		if (!b.admissionId && b.visitId && !VISIT_DONE.includes((await ctx.db.get(b.visitId))?.status ?? 'completed'))
			throw new ConvexError('Complete the visit before claiming it, so every charge is on the claim.');
		const cover = (await loadCover(ctx, b.enrolmentId))!;
		const visit = b.visitId ? await ctx.db.get(b.visitId) : null;
		const admission = b.admissionId ? await ctx.db.get(b.admissionId) : null;
		const lines = b.lines.filter((l) => l.covered > 0).map((l) => ({ description: l.description, category: l.category, quantity: l.quantity, unitPrice: l.quantity ? Math.round((l.covered / l.quantity) * 100) / 100 : l.covered, amount: l.covered }));
		const claimNo = await ids.seq(ctx, 'CLM', 'claim');
		const id = await ctx.db.insert('claims', {
			claimNo,
			hmoId: cover.hmo._id,
			enrolmentId: cover.enrolment._id,
			patientId: b.patientId,
			billId,
			visitId: b.visitId,
			admissionId: b.admissionId,
			paCode: admission?.paCode,
			diagnosis: admission?.diagnosis ?? visit?.diagnoses?.join('; '),
			lines,
			amount: b.coveredTotal,
			paidAmount: 0,
			status: 'draft',
			serviceDate: admission?.admittedAt ?? b._creationTime,
			batch: month(),
			history: [{ at: Date.now(), status: 'draft', by: viewer.name, note: `From bill ${b.billNo}` }]
		});
		await ctx.db.patch(billId, { claimId: id });
		await recordClaimChange(ctx, [{ status: 'draft', count: 1, amount: b.coveredTotal }]);
		await audit(ctx, viewer, 'create_claim', 'claims', id, `${claimNo} ₦${b.coveredTotal}`);
		return id;
	}
});

export const claim = query({
	args: { token: v.string(), id: v.id('claims') },
	handler: async (ctx, { token, id }) => {
		await requireHospital(ctx, token);
		const c = await ctx.db.get(id);
		if (!c) throw new ConvexError('Claim not found.');
		const [hmo, e, bill] = await Promise.all([ctx.db.get(c.hmoId), ctx.db.get(c.enrolmentId), c.billId ? ctx.db.get(c.billId) : null]);
		const plan = e ? await ctx.db.get(e.planId) : null;
		return { ...c, hmo, enroleeNo: e?.enroleeNo, planName: plan?.name, scheme: plan?.scheme, billNo: bill?.billNo, next: CLAIM_NEXT[c.status], ...(await patientBrief(ctx, c.patientId)) };
	}
});

export const moveClaim = mutation({
	args: {
		token: v.string(),
		ids: v.array(v.id('claims')),
		to: v.string(),
		note: v.optional(v.string()),
		approvedAmount: v.optional(v.number()),
		paidAmount: v.optional(v.number())
	},
	handler: async (ctx, { token, ids: claimIds, to, note, approvedAmount, paidAmount }) => {
		const viewer = await requireHospital(ctx, token, H_NHIS);
		const target = to as ClaimStatus;
		for (const id of claimIds) {
			const c = await ctx.db.get(id);
			if (!c) throw new ConvexError('Claim not found.');
			if (!CLAIM_NEXT[c.status]?.includes(target)) throw new ConvexError(`${c.claimNo} cannot move from ${c.status} to ${to}.`);
			if ((target === 'queried' || target === 'rejected') && !note?.trim()) throw new ConvexError('Record the HMO’s reason.');
			const patch: Partial<Doc<'claims'>> = { status: target };
			if (target === 'submitted') patch.submittedAt = Date.now();
			if (target === 'approved') patch.approvedAmount = approvedAmount ?? c.amount;
			if (target === 'part_paid' || target === 'paid') {
				const due = (c.approvedAmount ?? c.amount) - c.paidAmount;
				const amt = target === 'paid' ? (paidAmount ?? due) : (paidAmount ?? 0);
				if (!(amt > 0)) throw new ConvexError('Enter the amount the HMO paid.');
				patch.paidAmount = c.paidAmount + amt;
				if (target === 'part_paid' && patch.paidAmount >= (c.approvedAmount ?? c.amount)) patch.status = 'paid';
				if (patch.status === 'paid') patch.paidAt = Date.now();
			}
			if (target === 'draft') patch.submittedAt = undefined;
			patch.history = [...c.history, { at: Date.now(), status: patch.status!, by: viewer.name, note }];
			await ctx.db.patch(id, patch);
			if (patch.status !== c.status)
				await recordClaimChange(ctx, [
					{ status: c.status, count: -1, amount: -c.amount },
					{ status: patch.status!, count: 1, amount: c.amount }
				]);
			await audit(ctx, viewer, `claim_${patch.status}`, 'claims', id, `${c.claimNo}${note ? `: ${note}` : ''}`);
		}
	}
});

/* ------------------------------------------------------------------ */
/* Capitation and the NHIS dashboard                                   */
/* ------------------------------------------------------------------ */

export const capitation = query({
	args: { token: v.string(), month: v.optional(v.string()) },
	handler: async (ctx, { token, month: m }) => {
		await requireHospital(ctx, token);
		const period = m ?? month();
		const [hmos, plans, monthPayments, recent] = await Promise.all([
			ctx.db.query('hmos').collect(),
			ctx.db.query('insurancePlans').collect(),
			ctx.db.query('capitationPayments').withIndex('by_month', (q) => q.eq('month', period)).collect(),
			ctx.db.query('capitationPayments').order('desc').take(50)
		]);
		const planMap = new Map(plans.map((p) => [p._id, p]));
		const rows = await Promise.all(
			hmos.map(async (h) => {
				const mine = (await activeEnrolments(ctx, h._id)).filter(
					(e) => e.primaryFacility === HOSPITAL_NAME && e.validFrom.slice(0, 7) <= period && e.validTo.slice(0, 7) >= period
				);
				const expected = mine.reduce((s, e) => s + (planMap.get(e.planId)?.capitationRate ?? 0), 0);
				const paid = monthPayments.filter((p) => p.hmoId === h._id);
				return { hmoId: h._id, hmoName: h.name, type: h.type, enrolees: mine.length, expected, received: paid.reduce((s, p) => s + p.received, 0), payments: paid };
			})
		);
		return {
			period,
			rows: rows.filter((r) => r.enrolees || r.received),
			history: recent.sort((a, b) => b.receivedAt - a.receivedAt).map((p) => ({ ...p, hmoName: hmos.find((h) => h._id === p.hmoId)?.name ?? '—' }))
		};
	}
});

export const recordCapitation = mutation({
	args: { token: v.string(), hmoId: v.id('hmos'), month: v.string(), enrolees: v.number(), expected: v.number(), received: v.number(), reference: v.optional(v.string()) },
	handler: async (ctx, { token, ...p }) => {
		const viewer = await requireHospital(ctx, token, H_NHIS);
		if (!(p.received > 0)) throw new ConvexError('Enter the amount received.');
		if (!/^\d{4}-\d{2}$/.test(p.month)) throw new ConvexError('Choose the capitation month.');
		const id = await ctx.db.insert('capitationPayments', { ...p, receivedAt: Date.now(), recordedByName: viewer.name });
		await audit(ctx, viewer, 'record_capitation', 'capitationPayments', id, `${p.month} ₦${p.received}`);
	}
});

export const dashboard = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireHospital(ctx, token);
		const now = Date.now();
		const in30 = new Date(now + 30 * 86_400_000).toISOString().slice(0, 10);
		const monthStart = new Date(`${month()}-01T00:00:00Z`).getTime();
		const [live, expiring, paPending, paDecided, outstanding, paidThisMonthRows, hmos, unclaimedBills, totals] = await Promise.all([
			liveEnrolments(ctx, today()),
			liveEnrolments(ctx, today(), in30),
			ctx.db.query('preauths').withIndex('by_status', (q) => q.eq('status', 'requested')).collect(),
			Promise.all(
				(['approved', 'used'] as const).map((s) =>
					ctx.db.query('preauths').withIndex('by_status_decided', (q) => q.eq('status', s).gt('decidedAt', now - 30 * 86_400_000)).collect()
				)
			),
			outstandingClaims(ctx),
			ctx.db.query('claims').withIndex('by_paid_at', (q) => q.gte('paidAt', monthStart)).collect(),
			ctx.db.query('hmos').collect(),
			unclaimedInsuredBills(ctx),
			claimTotals(ctx)
		]);
		const sum = (rows: Doc<'claims'>[], f: (c: Doc<'claims'>) => number) => rows.reduce((s, c) => s + f(c), 0);
		const byStatus = CLAIM_STATUSES.map((s) => ({ status: s, count: totals[s].count, amount: totals[s].amount }));
		const aging = [
			{ label: '0–30 days', min: 0, max: 30 },
			{ label: '31–60 days', min: 31, max: 60 },
			{ label: '61–90 days', min: 61, max: 90 },
			{ label: '90+ days', min: 91, max: 100000 }
		].map((b) => ({
			label: b.label,
			value: sum(
				outstanding.filter((c) => {
					const d = Math.floor((now - (c.submittedAt ?? c._creationTime)) / 86_400_000);
					return d >= b.min && d <= b.max;
				}),
				owed
			)
		}));
		const top = hmos
			.map((h) => ({ name: h.name, value: sum(outstanding.filter((c) => c.hmoId === h._id), owed) }))
			.filter((x) => x.value > 0)
			.sort((a, b) => b.value - a.value)
			.slice(0, 6);
		return {
			active: live.length,
			expiringSoon: expiring.length,
			paPending: paPending.length,
			paApproved30: paDecided.flat().length,
			unclaimed: unclaimedBills.length,
			unclaimedValue: unclaimedBills.reduce((s, b) => s + b.coveredTotal, 0),
			receivable: sum(outstanding, owed),
			paidThisMonth: sum(paidThisMonthRows, (c) => c.paidAmount),
			rejected: totals.rejected.amount,
			byStatus,
			aging,
			top,
			insurers: hmos.filter((h) => h.active).length
		};
	}
});

/**
 * Rebuild the claim totals from the claims. Run once on a deployment that had
 * claims before the totals existed: `npx convex run hospital/nhis:rebuildClaimStats`.
 */
export const rebuildClaimStats = internalMutation({
	args: {},
	handler: async (ctx) => rebuildTotals(ctx)
});

