import { ConvexError, v } from 'convex/values';
import { mutation, query, type MutationCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { H_CLINICAL, H_FRONT, H_PRESCRIBERS, VISIT_TYPES, type VisitStatus } from '../lib/hospital';
import { audit, ids, nextSeq, requireHospital } from '../lib/server';
import { addToBill, assertPayer, loadCover, patientBrief, serviceByCode } from '../lib/hospitalServer';
import { payerV, vitalsV } from '../schema';

const sod = () => {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	return d.getTime();
};

async function loadVisit(ctx: MutationCtx, id: Id<'visits'>) {
	const visit = await ctx.db.get(id);
	if (!visit) throw new ConvexError('Visit not found.');
	return visit;
}

function assertOpen(visit: Doc<'visits'>) {
	if (['completed', 'cancelled', 'admitted'].includes(visit.status))
		throw new ConvexError(`This visit is already ${visit.status.replace('_', ' ')}.`);
}

/** Today's OPD queue (or any status / date range). */
export const queue = query({
	args: { token: v.string(), scope: v.optional(v.union(v.literal('today'), v.literal('week'), v.literal('all'))), status: v.optional(v.string()) },
	handler: async (ctx, { token, scope = 'today', status }) => {
		await requireHospital(ctx, token);
		const from = scope === 'today' ? sod() : scope === 'week' ? sod() - 6 * 86_400_000 : 0;
		let rows = await ctx.db
			.query('visits')
			.withIndex('by_creation_time', (q) => q.gte('_creationTime', from))
			.order('desc')
			.take(500);
		if (status) rows = rows.filter((r) => r.status === status);
		return Promise.all(rows.map(async (r) => ({ ...r, ...(await patientBrief(ctx, r.patientId)) })));
	}
});

export const get = query({
	args: { token: v.string(), id: v.id('visits') },
	handler: async (ctx, { token, id }) => {
		await requireHospital(ctx, token);
		const visit = await ctx.db.get(id);
		if (!visit) throw new ConvexError('Visit not found.');
		const [patient, notes, prescriptions, orders, bills, admission, cover, history] = await Promise.all([
			ctx.db.get(visit.patientId),
			ctx.db.query('clinicalNotes').withIndex('by_visit', (q) => q.eq('visitId', id)).order('desc').collect(),
			ctx.db.query('prescriptions').withIndex('by_visit', (q) => q.eq('visitId', id)).order('desc').collect(),
			ctx.db.query('orders').withIndex('by_patient', (q) => q.eq('patientId', visit.patientId)).collect(),
			ctx.db.query('hospitalBills').withIndex('by_visit', (q) => q.eq('visitId', id)).collect(),
			visit.status === 'admitted'
				? (await ctx.db.query('admissions').withIndex('by_patient', (q) => q.eq('patientId', visit.patientId)).collect()).find((a) => a.visitId === id) ?? null
				: null,
			loadCover(ctx, visit.enrolmentId),
			ctx.db.query('visits').withIndex('by_patient', (q) => q.eq('patientId', visit.patientId)).order('desc').take(8)
		]);
		return {
			visit,
			patient: patient ? { ...patient, name: [patient.firstName, patient.otherNames, patient.lastName].filter(Boolean).join(' ') } : null,
			notes,
			prescriptions,
			orders: orders.filter((o) => o.hospitalVisitId === id),
			bill: bills.find((b) => b.status !== 'void') ?? null,
			admission,
			cover: cover ? { enroleeNo: cover.enrolment.enroleeNo, hmo: cover.hmo.name, plan: cover.plan.name, scheme: cover.plan.scheme, live: cover.live, validTo: cover.enrolment.validTo, coverage: cover.plan.coverage, drugCopay: cover.plan.drugCopayPercent } : null,
			history: history.filter((h) => h._id !== id)
		};
	}
});

/** Register a patient for an outpatient visit and open their bill with the consultation fee. */
export const checkIn = mutation({
	args: {
		token: v.string(),
		patientId: v.id('patients'),
		type: v.union(v.literal('new'), v.literal('follow_up'), v.literal('emergency'), v.literal('antenatal')),
		department: v.string(),
		doctorId: v.optional(v.id('users')),
		payer: payerV,
		enrolmentId: v.optional(v.id('enrolments')),
		appointmentId: v.optional(v.id('appointments')),
		complaints: v.optional(v.string())
	},
	handler: async (ctx, args) => {
		const viewer = await requireHospital(ctx, args.token, H_FRONT);
		const patient = await ctx.db.get(args.patientId);
		if (!patient) throw new ConvexError('Patient not found.');
		const open = (await ctx.db.query('visits').withIndex('by_patient', (q) => q.eq('patientId', args.patientId)).order('desc').take(5)).find(
			(x) => x._creationTime >= sod() && !['completed', 'cancelled', 'admitted'].includes(x.status)
		);
		if (open) throw new ConvexError(`${patient.firstName} already has an open visit today (${open.visitNo}, queue #${open.queueNo}).`);
		await assertPayer(ctx, args.payer, args.enrolmentId, args.patientId);
		const doctor = args.doctorId ? await ctx.db.get(args.doctorId) : null;
		const visitNo = await ids.seq(ctx, 'OPD', 'visit');
		const queueNo = await nextSeq(ctx, `queue-${new Date().toISOString().slice(0, 10)}`);
		const visitId = await ctx.db.insert('visits', {
			visitNo,
			queueNo,
			patientId: args.patientId,
			type: args.type,
			department: args.department,
			doctorId: doctor?._id,
			doctorName: doctor?.name,
			appointmentId: args.appointmentId,
			payer: args.payer,
			enrolmentId: args.payer === 'self' || args.payer === 'corporate' ? undefined : args.enrolmentId,
			status: 'waiting',
			complaints: args.complaints,
			triageLevel: args.type === 'emergency' ? 'red' : undefined,
			createdBy: viewer._id,
			createdByName: viewer.name
		});
		if (args.appointmentId) await ctx.db.patch(args.appointmentId, { status: 'ongoing', visitId });

		const code = args.type === 'emergency' ? 'CONS-EMG' : args.type === 'follow_up' ? 'CONS-FU' : args.type === 'antenatal' ? 'ANC-VISIT' : 'CONS-GP';
		const svc = (await serviceByCode(ctx, code)) ?? (await serviceByCode(ctx, 'CONS-GP'));
		if (svc)
			await addToBill(ctx, { patientId: args.patientId, visitId, payer: args.payer, enrolmentId: args.enrolmentId }, [
				{ description: `${svc.name} (${VISIT_TYPES[args.type]})`, category: svc.billCategory, quantity: 1, unitPrice: svc.price, ref: visitNo }
			]);
		if (doctor)
			await ctx.db.insert('notifications', {
				userId: doctor._id,
				read: false,
				kind: 'visit',
				title: args.type === 'emergency' ? '🔴 Emergency patient waiting' : 'New patient in your queue',
				body: `#${queueNo} · ${patient.firstName} ${patient.lastName} · ${args.department}`,
				link: `/hospital/opd/${visitId}`
			});
		await audit(ctx, viewer, 'opd_check_in', 'visits', visitId, visitNo);
		return { visitId, visitNo, queueNo };
	}
});

export const triage = mutation({
	args: {
		token: v.string(),
		id: v.id('visits'),
		vitals: vitalsV,
		triageLevel: v.union(v.literal('green'), v.literal('yellow'), v.literal('red')),
		complaints: v.optional(v.string())
	},
	handler: async (ctx, { token, id, vitals, triageLevel, complaints }) => {
		const viewer = await requireHospital(ctx, token, H_CLINICAL);
		const visit = await loadVisit(ctx, id);
		assertOpen(visit);
		await ctx.db.patch(id, {
			vitals: { ...vitals, at: Date.now(), by: viewer.name },
			triageLevel,
			triagedByName: viewer.name,
			complaints: complaints ?? visit.complaints,
			status: visit.status === 'waiting' ? 'triaged' : visit.status
		});
		await ctx.db.insert('clinicalNotes', {
			patientId: visit.patientId,
			visitId: id,
			kind: 'nursing',
			body: `Triage: ${triageLevel.toUpperCase()}${complaints ? ` — ${complaints}` : ''}`,
			vitals: { ...vitals, at: Date.now(), by: viewer.name },
			authorId: viewer._id,
			authorName: viewer.name,
			authorRole: viewer.role
		});
	}
});

export const startConsult = mutation({
	args: { token: v.string(), id: v.id('visits') },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireHospital(ctx, token, H_PRESCRIBERS);
		const visit = await loadVisit(ctx, id);
		assertOpen(visit);
		await ctx.db.patch(id, {
			status: 'in_consultation',
			consultedAt: visit.consultedAt ?? Date.now(),
			doctorId: visit.doctorId ?? viewer._id,
			doctorName: visit.doctorName ?? viewer.name
		});
	}
});

export const saveConsult = mutation({
	args: {
		token: v.string(),
		id: v.id('visits'),
		complaints: v.optional(v.string()),
		history: v.optional(v.string()),
		examination: v.optional(v.string()),
		diagnoses: v.optional(v.array(v.string())),
		plan: v.optional(v.string())
	},
	handler: async (ctx, { token, id, ...notes }) => {
		const viewer = await requireHospital(ctx, token, H_PRESCRIBERS);
		const visit = await loadVisit(ctx, id);
		assertOpen(visit);
		await ctx.db.patch(id, {
			...notes,
			status: visit.status === 'waiting' || visit.status === 'triaged' ? 'in_consultation' : visit.status,
			consultedAt: visit.consultedAt ?? Date.now(),
			doctorId: visit.doctorId ?? viewer._id,
			doctorName: visit.doctorName ?? viewer.name
		});
	}
});

export const setStatus = mutation({
	args: { token: v.string(), id: v.id('visits'), status: v.union(v.literal('awaiting_results'), v.literal('in_consultation'), v.literal('completed'), v.literal('cancelled')) },
	handler: async (ctx, { token, id, status }) => {
		const viewer = await requireHospital(ctx, token, status === 'cancelled' ? H_FRONT : H_CLINICAL);
		const visit = await loadVisit(ctx, id);
		assertOpen(visit);
		if (status === 'completed' && !visit.diagnoses?.length && visit.type !== 'antenatal')
			throw new ConvexError('Record at least one diagnosis before closing the visit.');
		await ctx.db.patch(id, { status: status as VisitStatus, completedAt: status === 'completed' ? Date.now() : undefined });
		if (visit.appointmentId && (status === 'completed' || status === 'cancelled'))
			await ctx.db.patch(visit.appointmentId, { status: status === 'completed' ? 'completed' : 'cancelled' });
		await audit(ctx, viewer, `opd_${status}`, 'visits', id, visit.visitNo);
	}
});

export const addNote = mutation({
	args: { token: v.string(), visitId: v.optional(v.id('visits')), admissionId: v.optional(v.id('admissions')), kind: v.string(), body: v.string(), vitals: v.optional(vitalsV) },
	handler: async (ctx, { token, visitId, admissionId, kind, body, vitals }) => {
		const viewer = await requireHospital(ctx, token, H_CLINICAL);
		if (!body.trim()) throw new ConvexError('Write the note first.');
		const parent = visitId ? await ctx.db.get(visitId) : admissionId ? await ctx.db.get(admissionId) : null;
		if (!parent) throw new ConvexError('Visit or admission not found.');
		await ctx.db.insert('clinicalNotes', {
			patientId: parent.patientId,
			visitId,
			admissionId,
			kind,
			body: body.trim(),
			vitals: vitals ? { ...vitals, at: Date.now(), by: viewer.name } : undefined,
			authorId: viewer._id,
			authorName: viewer.name,
			authorRole: viewer.role
		});
	}
});

/* ------------------------------------------------------------------ */
/* Appointments                                                        */
/* ------------------------------------------------------------------ */

export const appointments = query({
	args: { token: v.string(), from: v.optional(v.number()), to: v.optional(v.number()) },
	handler: async (ctx, { token, from, to }) => {
		await requireHospital(ctx, token);
		const rows = await ctx.db
			.query('appointments')
			.withIndex('by_scheduled', (q) => q.gte('scheduledAt', from ?? 0).lt('scheduledAt', to ?? Number.MAX_SAFE_INTEGER))
			.order('desc')
			.take(500);
		return Promise.all(rows.map(async (r) => ({ ...r, ...(await patientBrief(ctx, r.patientId)) })));
	}
});

export const book = mutation({
	args: {
		token: v.string(),
		patientId: v.id('patients'),
		doctorId: v.optional(v.id('users')),
		department: v.string(),
		type: v.string(),
		scheduledAt: v.number(),
		reason: v.optional(v.string())
	},
	handler: async (ctx, { token, doctorId, ...a }) => {
		const viewer = await requireHospital(ctx, token, H_FRONT);
		if (a.scheduledAt < Date.now() - 15 * 60_000) throw new ConvexError('Choose a time in the future.');
		const doctor = doctorId ? await ctx.db.get(doctorId) : null;
		if (doctor) {
			const clash = (await ctx.db.query('appointments').withIndex('by_scheduled', (q) => q.gte('scheduledAt', a.scheduledAt - 14 * 60_000).lt('scheduledAt', a.scheduledAt + 15 * 60_000)).collect()).find(
				(x) => x.doctorId === doctor._id && ['upcoming', 'ongoing'].includes(x.status)
			);
			if (clash) throw new ConvexError(`${doctor.name} already has an appointment within 15 minutes of that time.`);
		}
		const appointmentNo = await ids.seq(ctx, 'APT', 'appointment');
		const id = await ctx.db.insert('appointments', { ...a, appointmentNo, doctorId: doctor?._id, doctorName: doctor?.name, status: 'upcoming', createdBy: viewer._id });
		await audit(ctx, viewer, 'book_appointment', 'appointments', id, appointmentNo);
		return id;
	}
});

export const updateAppointment = mutation({
	args: {
		token: v.string(),
		id: v.id('appointments'),
		action: v.union(v.literal('reschedule'), v.literal('cancel'), v.literal('no_show'), v.literal('complete')),
		scheduledAt: v.optional(v.number()),
		reason: v.optional(v.string())
	},
	handler: async (ctx, { token, id, action, scheduledAt, reason }) => {
		const viewer = await requireHospital(ctx, token, H_FRONT);
		const appt = await ctx.db.get(id);
		if (!appt) throw new ConvexError('Appointment not found.');
		if (['completed', 'cancelled', 'no_show'].includes(appt.status)) throw new ConvexError(`This appointment is already ${appt.status.replace('_', ' ')}.`);
		if (action === 'reschedule') {
			if (!scheduledAt || scheduledAt < Date.now()) throw new ConvexError('Choose a new time in the future.');
			await ctx.db.patch(id, { status: 'rescheduled', previousAt: appt.scheduledAt, scheduledAt, cancelReason: reason });
		} else if (action === 'cancel') {
			if (!reason?.trim()) throw new ConvexError('Give a reason for cancelling.');
			await ctx.db.patch(id, { status: 'cancelled', cancelReason: reason });
		} else await ctx.db.patch(id, { status: action === 'no_show' ? 'no_show' : 'completed' });
		await audit(ctx, viewer, `appointment_${action}`, 'appointments', id, appt.appointmentNo);
	}
});

