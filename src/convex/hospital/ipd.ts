import { ConvexError, v } from 'convex/values';
import { mutation, query } from '../_generated/server';
import type { Id } from '../_generated/dataModel';
import { DISCHARGE_TYPES, H_ADMIN, H_CLINICAL, H_PRESCRIBERS } from '../lib/hospital';
import { audit, ids, requireHospital } from '../lib/server';
import { addToBill, assertPayer, daysBetween, loadCover, patientBrief } from '../lib/hospitalServer';
import { payerV } from '../schema';

/** Wards with their beds and who is in each bed: the bed board. */
export const board = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireHospital(ctx, token);
		const [wards, beds, admissions] = await Promise.all([
			ctx.db.query('wards').collect(),
			ctx.db.query('beds').collect(),
			ctx.db.query('admissions').withIndex('by_status', (q) => q.eq('status', 'admitted')).collect()
		]);
		const byId = new Map(admissions.map((a) => [a._id, a]));
		return Promise.all(
			wards
				.sort((a, b) => a.name.localeCompare(b.name))
				.map(async (w) => ({
					...w,
					beds: await Promise.all(
						beds
							.filter((b) => b.wardId === w._id)
							.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
							.map(async (b) => {
								const adm = b.admissionId ? byId.get(b.admissionId) : undefined;
								return {
									...b,
									admission: adm
										? { _id: adm._id, admissionNo: adm.admissionNo, admittedAt: adm.admittedAt, payer: adm.payer, ...(await patientBrief(ctx, adm.patientId)) }
										: null
								};
							})
					)
				}))
		);
	}
});

export const saveWard = mutation({
	args: {
		token: v.string(),
		id: v.optional(v.id('wards')),
		name: v.string(),
		type: v.string(),
		floor: v.optional(v.string()),
		dailyRate: v.number(),
		nurseInCharge: v.optional(v.string()),
		beds: v.optional(v.number()),
		active: v.optional(v.boolean())
	},
	handler: async (ctx, { token, id, beds, active, ...w }) => {
		const viewer = await requireHospital(ctx, token, H_ADMIN);
		if (!w.name.trim()) throw new ConvexError('Give the ward a name.');
		if (w.dailyRate < 0) throw new ConvexError('The daily bed rate cannot be negative.');
		let wardId = id;
		if (id) await ctx.db.patch(id, { ...w, active: active ?? true });
		else wardId = await ctx.db.insert('wards', { ...w, active: true });
		if (beds && beds > 0) {
			const existing = await ctx.db.query('beds').withIndex('by_ward', (q) => q.eq('wardId', wardId!)).collect();
			const prefix = w.name.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'B';
			for (let i = 1; i <= Math.min(beds, 60); i++)
				await ctx.db.insert('beds', { wardId: wardId!, label: `${prefix}-${String(existing.length + i).padStart(2, '0')}`, status: 'available' });
		}
		await audit(ctx, viewer, id ? 'update_ward' : 'create_ward', 'wards', wardId, w.name);
		return wardId;
	}
});

export const setBedStatus = mutation({
	args: { token: v.string(), id: v.id('beds'), status: v.union(v.literal('available'), v.literal('cleaning'), v.literal('maintenance')) },
	handler: async (ctx, { token, id, status }) => {
		await requireHospital(ctx, token, H_CLINICAL);
		const bed = await ctx.db.get(id);
		if (!bed) throw new ConvexError('Bed not found.');
		if (bed.status === 'occupied') throw new ConvexError('Discharge or transfer the patient before changing this bed.');
		await ctx.db.patch(id, { status });
	}
});

export const list = query({
	args: { token: v.string(), status: v.optional(v.string()) },
	handler: async (ctx, { token, status }) => {
		await requireHospital(ctx, token);
		const rows = status
			? await ctx.db.query('admissions').withIndex('by_status', (q) => q.eq('status', status as 'admitted')).order('desc').collect()
			: await ctx.db.query('admissions').order('desc').take(300);
		const wards = new Map((await ctx.db.query('wards').collect()).map((w) => [w._id, w]));
		return Promise.all(
			rows.map(async (a) => {
				const bed = await ctx.db.get(a.bedId);
				return { ...a, wardName: wards.get(a.wardId)?.name ?? '—', bedLabel: bed?.label ?? '—', days: daysBetween(a.admittedAt, a.dischargedAt ?? Date.now()), ...(await patientBrief(ctx, a.patientId)) };
			})
		);
	}
});

export const get = query({
	args: { token: v.string(), id: v.id('admissions') },
	handler: async (ctx, { token, id }) => {
		await requireHospital(ctx, token);
		const a = await ctx.db.get(id);
		if (!a) throw new ConvexError('Admission not found.');
		const [patient, ward, bed, notes, prescriptions, orders, bills, cover, preauths] = await Promise.all([
			ctx.db.get(a.patientId),
			ctx.db.get(a.wardId),
			ctx.db.get(a.bedId),
			ctx.db.query('clinicalNotes').withIndex('by_admission', (q) => q.eq('admissionId', id)).order('desc').collect(),
			ctx.db.query('prescriptions').withIndex('by_admission', (q) => q.eq('admissionId', id)).order('desc').collect(),
			ctx.db.query('orders').withIndex('by_patient', (q) => q.eq('patientId', a.patientId)).collect(),
			ctx.db.query('hospitalBills').withIndex('by_admission', (q) => q.eq('admissionId', id)).collect(),
			loadCover(ctx, a.enrolmentId),
			a.enrolmentId ? ctx.db.query('preauths').withIndex('by_enrolment', (q) => q.eq('enrolmentId', a.enrolmentId!)).collect() : []
		]);
		return {
			admission: { ...a, days: daysBetween(a.admittedAt, a.dischargedAt ?? Date.now()) },
			patient: patient ? { ...patient, name: [patient.firstName, patient.otherNames, patient.lastName].filter(Boolean).join(' ') } : null,
			ward,
			bed,
			notes,
			prescriptions,
			orders: orders.filter((o) => o.admissionId === id),
			bill: bills.find((b) => b.status !== 'void') ?? null,
			cover: cover ? { enroleeNo: cover.enrolment.enroleeNo, hmo: cover.hmo.name, plan: cover.plan.name, live: cover.live, paRequiredAbove: cover.plan.paRequiredAbove, inpatient: cover.plan.coverage.inpatient } : null,
			preauths: preauths.filter((p) => !p.admissionId || p.admissionId === id)
		};
	}
});

export const admit = mutation({
	args: {
		token: v.string(),
		patientId: v.id('patients'),
		visitId: v.optional(v.id('visits')),
		bedId: v.id('beds'),
		doctorId: v.optional(v.id('users')),
		reason: v.string(),
		diagnosis: v.optional(v.string()),
		payer: payerV,
		enrolmentId: v.optional(v.id('enrolments')),
		paCode: v.optional(v.string())
	},
	handler: async (ctx, args) => {
		const viewer = await requireHospital(ctx, args.token, H_CLINICAL);
		if (!args.reason.trim()) throw new ConvexError('Enter the reason for admission.');
		const current = (await ctx.db.query('admissions').withIndex('by_patient', (q) => q.eq('patientId', args.patientId)).collect()).find((a) => a.status === 'admitted');
		if (current) throw new ConvexError(`This patient is already on admission (${current.admissionNo}).`);
		const bed = await ctx.db.get(args.bedId);
		if (!bed || bed.status !== 'available') throw new ConvexError('That bed is not available. Pick another bed.');
		const ward = (await ctx.db.get(bed.wardId))!;
		const cover = await assertPayer(ctx, args.payer, args.enrolmentId, args.patientId);
		if (cover && !cover.plan.coverage.inpatient)
			throw new ConvexError(`${cover.plan.name} does not cover admission. Admit as self-pay, or ask the HMO for an exception.`);
		if (cover && !args.paCode?.trim())
			throw new ConvexError('Insured admissions need a pre-authorisation (PA) code from the HMO. Request one on the NHIS desk first.');
		const doctor = args.doctorId ? await ctx.db.get(args.doctorId) : viewer.role === 'doctor' ? viewer : null;
		const admissionNo = await ids.seq(ctx, 'ADM', 'admission');
		const id = await ctx.db.insert('admissions', {
			admissionNo,
			patientId: args.patientId,
			visitId: args.visitId,
			wardId: ward._id,
			bedId: bed._id,
			doctorId: doctor?._id,
			doctorName: doctor?.name ?? viewer.name,
			reason: args.reason.trim(),
			diagnosis: args.diagnosis,
			payer: args.payer,
			enrolmentId: cover ? args.enrolmentId : undefined,
			paCode: args.paCode?.trim() || undefined,
			status: 'admitted',
			admittedAt: Date.now(),
			bedHistory: [{ at: Date.now(), wardName: ward.name, bed: bed.label, by: viewer.name }],
			createdBy: viewer._id
		});
		await ctx.db.patch(bed._id, { status: 'occupied', admissionId: id });
		if (args.visitId) {
			await ctx.db.patch(args.visitId, { status: 'admitted', completedAt: Date.now() });
			// Charges raised during the visit follow the patient onto the admission bill.
			const visitBill = (await ctx.db.query('hospitalBills').withIndex('by_visit', (q) => q.eq('visitId', args.visitId)).collect()).find((b) => b.status !== 'void');
			if (visitBill) await ctx.db.patch(visitBill._id, { admissionId: id });
		}
		if (args.paCode && args.enrolmentId) {
			const pa = (await ctx.db.query('preauths').withIndex('by_enrolment', (q) => q.eq('enrolmentId', args.enrolmentId!)).collect()).find((p) => p.code === args.paCode && p.status === 'approved');
			if (pa) await ctx.db.patch(pa._id, { status: 'used', admissionId: id });
		}
		await audit(ctx, viewer, 'admit', 'admissions', id, `${admissionNo} · ${ward.name} ${bed.label}`);
		return id;
	}
});

export const transfer = mutation({
	args: { token: v.string(), id: v.id('admissions'), bedId: v.id('beds') },
	handler: async (ctx, { token, id, bedId }) => {
		const viewer = await requireHospital(ctx, token, H_CLINICAL);
		const a = await ctx.db.get(id);
		if (!a || a.status !== 'admitted') throw new ConvexError('Only current admissions can be transferred.');
		const bed = await ctx.db.get(bedId);
		if (!bed || bed.status !== 'available') throw new ConvexError('That bed is not available.');
		const fromWard = await ctx.db.get(a.wardId);
		const toWard = (await ctx.db.get(bed.wardId))!;
		// Bill the days spent in the old ward at its rate before moving.
		const since = a.bedHistory.at(-1)?.at ?? a.admittedAt;
		const days = daysBetween(since, Date.now());
		if (fromWard)
			await addToBill(ctx, { patientId: a.patientId, admissionId: id, payer: a.payer, enrolmentId: a.enrolmentId }, [
				{ description: `Bed — ${fromWard.name} (${days} day${days > 1 ? 's' : ''})`, category: 'inpatient', quantity: days, unitPrice: fromWard.dailyRate, ref: a.admissionNo }
			]);
		await ctx.db.patch(a.bedId, { status: 'cleaning', admissionId: undefined });
		await ctx.db.patch(bed._id, { status: 'occupied', admissionId: id });
		await ctx.db.patch(id, {
			wardId: toWard._id,
			bedId: bed._id,
			bedHistory: [...a.bedHistory, { at: Date.now(), wardName: toWard.name, bed: bed.label, by: viewer.name }]
		});
		await audit(ctx, viewer, 'transfer_bed', 'admissions', id, `${toWard.name} ${bed.label}`);
	}
});

export const discharge = mutation({
	args: {
		token: v.string(),
		id: v.id('admissions'),
		type: v.union(v.literal('routine'), v.literal('against_advice'), v.literal('referred'), v.literal('deceased')),
		summary: v.string(),
		followUp: v.optional(v.string())
	},
	handler: async (ctx, { token, id, type, summary, followUp }) => {
		const viewer = await requireHospital(ctx, token, H_PRESCRIBERS);
		const a = await ctx.db.get(id);
		if (!a || a.status !== 'admitted') throw new ConvexError('This patient is not on admission.');
		if (summary.trim().length < 15) throw new ConvexError('Write a discharge summary (diagnosis, treatment given and condition at discharge).');
		const ward = await ctx.db.get(a.wardId);
		const since = a.bedHistory.at(-1)?.at ?? a.admittedAt;
		const days = daysBetween(since, Date.now());
		const total = daysBetween(a.admittedAt, Date.now());
		await addToBill(ctx, { patientId: a.patientId, admissionId: id, payer: a.payer, enrolmentId: a.enrolmentId }, [
			{ description: `Bed — ${ward?.name ?? 'Ward'} (${days} day${days > 1 ? 's' : ''})`, category: 'inpatient', quantity: days, unitPrice: ward?.dailyRate ?? 0, ref: a.admissionNo },
			{ description: `Nursing care (${total} day${total > 1 ? 's' : ''})`, category: 'inpatient', quantity: total, unitPrice: 2500, ref: a.admissionNo }
		]);
		await ctx.db.patch(id, {
			status: type === 'deceased' ? 'deceased' : type === 'referred' ? 'referred' : 'discharged',
			dischargedAt: Date.now(),
			dischargeType: DISCHARGE_TYPES[type],
			dischargeSummary: summary.trim(),
			followUp
		});
		await ctx.db.patch(a.bedId, { status: 'cleaning', admissionId: undefined });
		await audit(ctx, viewer, 'discharge', 'admissions', id, `${a.admissionNo} · ${type}`);
	}
});

export const bedsAvailable = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireHospital(ctx, token);
		const wards = new Map((await ctx.db.query('wards').collect()).filter((w) => w.active).map((w) => [w._id as Id<'wards'>, w]));
		return (await ctx.db.query('beds').collect())
			.filter((b) => b.status === 'available' && wards.has(b.wardId))
			.map((b) => ({ _id: b._id, label: b.label, wardId: b.wardId, wardName: wards.get(b.wardId)!.name, dailyRate: wards.get(b.wardId)!.dailyRate }))
			.sort((a, b) => a.wardName.localeCompare(b.wardName) || a.label.localeCompare(b.label, undefined, { numeric: true }));
	}
});
