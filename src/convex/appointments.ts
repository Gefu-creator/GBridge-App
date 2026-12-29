import { ConvexError, v } from 'convex/values';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { LAB_BOOKING_ROLES, LAB_VISIT_TYPES, type Role } from './lib/constants';
import { audit, fullName, ids, isLab, notifyLab, notifyPatient, queueMessage, requireViewer, type Viewer } from './lib/server';

/**
 * Appointments at the diagnostic centre. A patient or the lab proposes a time;
 * the other side approves it from their dashboard. Moving the time hands the
 * approval back to the other side. Both sides are told about every change.
 */

type Side = 'patient' | 'lab';
type Appointment = Doc<'labAppointments'>;

const FRONT_DESK: Role[] = ['super_admin', 'lab_admin', 'receptionist'];
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const SLOT = 30 * MINUTE;
const MAX_OPEN_PER_PATIENT = 5;

const typeV = v.union(v.literal('sample_collection'), v.literal('imaging'), v.literal('consultation'), v.literal('result_review'));

/** Nigerian time (UTC+1, no daylight saving), for messages written on the server. */
export function whenText(at: number) {
	const d = new Date(at + 60 * MINUTE);
	const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()];
	const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
	const h = d.getUTCHours();
	const time = `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
	return `${day} ${d.getUTCDate()} ${month} ${d.getUTCFullYear()}, ${time}`;
}

function sideOf(viewer: Viewer): Side {
	if (viewer.role === 'patient') return 'patient';
	if (LAB_BOOKING_ROLES.includes(viewer.role as Role)) return 'lab';
	throw new ConvexError('You do not have permission to manage lab appointments.');
}

async function load(ctx: MutationCtx, viewer: Viewer, id: Id<'labAppointments'>) {
	const appt = await ctx.db.get('labAppointments', id);
	const side = sideOf(viewer);
	// A patient asking about someone else's appointment is told it does not exist.
	if (!appt || (side === 'patient' && appt.patientId !== viewer.patientId)) throw new ConvexError('Appointment not found.');
	return { appt, side };
}

function assertTime(at: number) {
	if (!Number.isFinite(at) || at <= Date.now()) throw new ConvexError('Choose a date and time in the future.');
	if (at > Date.now() + 365 * DAY) throw new ConvexError('Appointments can be booked up to a year ahead.');
}

const isOpen = (a: Appointment) => a.status === 'requested' || a.status === 'confirmed';

async function assertFree(ctx: MutationCtx, patientId: Id<'patients'>, at: number, except?: Id<'labAppointments'>) {
	const near = await ctx.db
		.query('labAppointments')
		.withIndex('by_patient', (q) => q.eq('patientId', patientId).gt('scheduledAt', at - SLOT).lt('scheduledAt', at + SLOT))
		.take(20);
	if (near.some((a) => a._id !== except && isOpen(a))) throw new ConvexError('There is already an appointment for this patient around that time.');
}

const hasPortal = async (ctx: QueryCtx, patientId: Id<'patients'>) =>
	!!(await ctx.db
		.query('users')
		.withIndex('by_patient', (q) => q.eq('patientId', patientId))
		.first());

const entry = (viewer: Viewer, action: string, note?: string) => ({ at: Date.now(), by: viewer.name, action, note: note || undefined });

/** Tell the patient (in-app, and by email / WhatsApp if they agreed) and the front desk. */
async function tellBoth(ctx: MutationCtx, appt: Appointment, toPatient: { title: string; body: string }, toLab: { title: string; body: string }) {
	await notifyPatient(ctx, appt.patientId, { ...toPatient, kind: 'appointment', link: '/patient/appointments' });
	await notifyLab(ctx, { ...toLab, kind: 'appointment', link: '/lab/appointments' }, FRONT_DESK);
	const patient = await ctx.db.get('patients', appt.patientId);
	if (!patient?.consentToMessaging) return;
	const body = `${toPatient.title}. ${toPatient.body}`;
	await queueMessage(ctx, { channel: 'email', to: patient.email, subject: `GBridge: ${toPatient.title}`, body, kind: 'appointment' });
	await queueMessage(ctx, { channel: 'whatsapp', to: patient.whatsapp || patient.phone, subject: `GBridge: ${toPatient.title}`, body, kind: 'appointment' });
}

const nameOf = async (ctx: MutationCtx, patientId: Id<'patients'>) => {
	const p = await ctx.db.get('patients', patientId);
	return p ? fullName(p) : 'Patient';
};

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export const list = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const viewer = await requireViewer(ctx, token);
		let rows: Appointment[] = [];
		if (isLab(viewer)) rows = await ctx.db.query('labAppointments').withIndex('by_scheduled').order('desc').take(500);
		else if (viewer.role === 'patient' && viewer.patientId)
			rows = await ctx.db
				.query('labAppointments')
				.withIndex('by_patient', (q) => q.eq('patientId', viewer.patientId!))
				.order('desc')
				.take(100);
		const side: Side | null = viewer.role === 'patient' ? 'patient' : LAB_BOOKING_ROLES.includes(viewer.role as Role) ? 'lab' : null;
		return Promise.all(
			rows.map(async (a) => {
				const patient = await ctx.db.get('patients', a.patientId);
				const tests = await Promise.all(a.testIds.map((id) => ctx.db.get('tests', id)));
				const portal = await hasPortal(ctx, a.patientId);
				const theirTurn = a.status === 'requested' && !!side && a.proposedBy !== side;
				return {
					...a,
					patientName: patient ? fullName(patient) : '—',
					patientNo: patient?.patientNo ?? '',
					patientPhone: patient?.phone ?? '',
					testNames: tests.flatMap((t) => (t ? [t.name] : [])),
					/** The signed-in side is the one who has to approve. */
					canApprove: theirTurn,
					/** No portal login, so the lab records a confirmation given by phone. */
					canConfirmForPatient: a.status === 'requested' && side === 'lab' && a.proposedBy === 'lab' && !portal,
					canChange: !!side && isOpen(a),
					canClose: side === 'lab' && a.status === 'confirmed'
				};
			})
		);
	}
});

/** How many appointments are waiting on the signed-in user, for the sidebar badge. */
export const pending = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const viewer = await requireViewer(ctx, token);
		if (viewer.role === 'patient') {
			if (!viewer.patientId) return 0;
			const mine = await ctx.db
				.query('labAppointments')
				.withIndex('by_patient', (q) => q.eq('patientId', viewer.patientId!))
				.order('desc')
				.take(100);
			return mine.filter((a) => a.status === 'requested' && a.proposedBy === 'lab').length;
		}
		if (!LAB_BOOKING_ROLES.includes(viewer.role as Role)) return 0;
		const waiting = await ctx.db
			.query('labAppointments')
			.withIndex('by_status', (q) => q.eq('status', 'requested'))
			.take(200);
		return waiting.filter((a) => a.proposedBy === 'patient').length;
	}
});

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

export const book = mutation({
	args: {
		token: v.string(),
		/** Lab staff name the patient; patients always book for themselves. */
		patientId: v.optional(v.id('patients')),
		testIds: v.array(v.id('tests')),
		type: typeV,
		scheduledAt: v.number(),
		notes: v.optional(v.string())
	},
	handler: async (ctx, { token, ...args }) => {
		const viewer = await requireViewer(ctx, token);
		const side = sideOf(viewer);
		const patientId = side === 'patient' ? viewer.patientId : args.patientId;
		if (!patientId) throw new ConvexError(side === 'patient' ? 'Your account is not linked to a patient record yet.' : 'Select the patient.');
		if (!(await ctx.db.get('patients', patientId))) throw new ConvexError('Patient not found.');
		assertTime(args.scheduledAt);
		const testIds = [...new Set(args.testIds)];
		if (testIds.length > 20) throw new ConvexError('Choose up to 20 tests per appointment.');
		for (const id of testIds) if (!(await ctx.db.get('tests', id))?.active) throw new ConvexError('One of the selected tests is no longer available.');
		await assertFree(ctx, patientId, args.scheduledAt);
		if (side === 'patient') {
			const upcoming = await ctx.db
				.query('labAppointments')
				.withIndex('by_patient', (q) => q.eq('patientId', patientId).gt('scheduledAt', Date.now()))
				.take(50);
			if (upcoming.filter(isOpen).length >= MAX_OPEN_PER_PATIENT)
				throw new ConvexError(`You already have ${MAX_OPEN_PER_PATIENT} upcoming appointments. Cancel one or call us to add more.`);
		}

		const appointmentNo = await ids.seq(ctx, 'APT', 'labAppointment');
		const id = await ctx.db.insert('labAppointments', {
			appointmentNo,
			patientId,
			testIds,
			type: args.type,
			scheduledAt: args.scheduledAt,
			notes: args.notes?.trim() || undefined,
			status: 'requested',
			proposedBy: side,
			history: [entry(viewer, side === 'patient' ? 'booked' : 'scheduled')],
			createdBy: viewer._id
		});
		const appt = (await ctx.db.get('labAppointments', id))!;
		const what = `${LAB_VISIT_TYPES[args.type].label} on ${whenText(args.scheduledAt)}`;
		const name = await nameOf(ctx, patientId);
		if (side === 'patient')
			await tellBoth(
				ctx,
				appt,
				{ title: 'Appointment request sent', body: `${what}. We will confirm it shortly.` },
				{ title: '📅 Appointment to approve', body: `${name} asked for ${what}.` }
			);
		else
			await tellBoth(
				ctx,
				appt,
				{ title: '📅 Please confirm your appointment', body: `GBridge scheduled you for ${what}. Approve it from your dashboard.` },
				{ title: 'Appointment scheduled', body: `${name}: ${what}. Waiting for the patient to approve.` }
			);
		await audit(ctx, viewer, 'book_appointment', 'labAppointments', id, appointmentNo);
		return { id, appointmentNo };
	}
});

export const respond = mutation({
	args: { token: v.string(), id: v.id('labAppointments'), accept: v.boolean(), reason: v.optional(v.string()) },
	handler: async (ctx, { token, id, accept, reason }) => {
		const viewer = await requireViewer(ctx, token);
		const { appt, side } = await load(ctx, viewer, id);
		if (appt.status !== 'requested') throw new ConvexError('This appointment is no longer waiting for approval.');
		// Approval belongs to the other side. The lab may record a phone confirmation for a patient with no login.
		const byPhone = side === 'lab' && appt.proposedBy === 'lab';
		if (appt.proposedBy === side && !(byPhone && !(await hasPortal(ctx, appt.patientId))))
			throw new ConvexError(side === 'patient' ? 'The lab still has to approve this appointment.' : 'The patient still has to approve this appointment.');
		if (accept && appt.scheduledAt <= Date.now()) throw new ConvexError('That time has passed. Propose a new time instead.');

		const status = accept ? ('confirmed' as const) : ('cancelled' as const);
		await ctx.db.patch('labAppointments', id, {
			status,
			cancelReason: accept ? undefined : reason?.trim() || 'Declined',
			history: [...appt.history, entry(viewer, accept ? (byPhone ? 'confirmed by phone' : 'approved') : 'declined', reason)]
		});
		const what = `${LAB_VISIT_TYPES[appt.type].label} on ${whenText(appt.scheduledAt)}`;
		const name = await nameOf(ctx, appt.patientId);
		if (accept)
			await tellBoth(
				ctx,
				appt,
				{ title: '✅ Appointment confirmed', body: `${what}. See you then.` },
				{ title: '✅ Appointment confirmed', body: `${name}: ${what}.` }
			);
		else
			await tellBoth(
				ctx,
				appt,
				{ title: 'Appointment declined', body: `${what}.${reason ? ` Reason: ${reason}` : ''}` },
				{ title: 'Appointment declined', body: `${name}: ${what}.${reason ? ` Reason: ${reason}` : ''}` }
			);
		await audit(ctx, viewer, accept ? 'approve_appointment' : 'decline_appointment', 'labAppointments', id, appt.appointmentNo);
	}
});

export const reschedule = mutation({
	args: { token: v.string(), id: v.id('labAppointments'), scheduledAt: v.number(), note: v.optional(v.string()) },
	handler: async (ctx, { token, id, scheduledAt, note }) => {
		const viewer = await requireViewer(ctx, token);
		const { appt, side } = await load(ctx, viewer, id);
		if (!isOpen(appt)) throw new ConvexError('This appointment is closed.');
		assertTime(scheduledAt);
		await assertFree(ctx, appt.patientId, scheduledAt, id);
		await ctx.db.patch('labAppointments', id, {
			scheduledAt,
			status: 'requested',
			proposedBy: side,
			history: [...appt.history, entry(viewer, `moved to ${whenText(scheduledAt)}`, note)]
		});
		const what = `${LAB_VISIT_TYPES[appt.type].label} moved to ${whenText(scheduledAt)}`;
		const name = await nameOf(ctx, appt.patientId);
		if (side === 'patient')
			await tellBoth(
				ctx,
				appt,
				{ title: 'New time sent', body: `${what}. Waiting for the lab to approve.` },
				{ title: '📅 New time to approve', body: `${name}: ${what}.` }
			);
		else
			await tellBoth(
				ctx,
				appt,
				{ title: '📅 Please confirm the new time', body: `${what}. Approve it from your dashboard.` },
				{ title: 'Appointment moved', body: `${name}: ${what}. Waiting for the patient to approve.` }
			);
		await audit(ctx, viewer, 'reschedule_appointment', 'labAppointments', id, appt.appointmentNo);
	}
});

export const cancel = mutation({
	args: { token: v.string(), id: v.id('labAppointments'), reason: v.optional(v.string()) },
	handler: async (ctx, { token, id, reason }) => {
		const viewer = await requireViewer(ctx, token);
		const { appt } = await load(ctx, viewer, id);
		if (!isOpen(appt)) throw new ConvexError('This appointment is closed.');
		await ctx.db.patch('labAppointments', id, {
			status: 'cancelled',
			cancelReason: reason?.trim() || undefined,
			history: [...appt.history, entry(viewer, 'cancelled', reason)]
		});
		const what = `${LAB_VISIT_TYPES[appt.type].label} on ${whenText(appt.scheduledAt)}${reason ? `. Reason: ${reason}` : ''}`;
		await tellBoth(
			ctx,
			appt,
			{ title: 'Appointment cancelled', body: what },
			{ title: 'Appointment cancelled', body: `${await nameOf(ctx, appt.patientId)}: ${what}` }
		);
		await audit(ctx, viewer, 'cancel_appointment', 'labAppointments', id, appt.appointmentNo);
	}
});

/** After the visit: the lab marks it done or missed. */
export const close = mutation({
	args: { token: v.string(), id: v.id('labAppointments'), outcome: v.union(v.literal('completed'), v.literal('no_show')) },
	handler: async (ctx, { token, id, outcome }) => {
		const viewer = await requireViewer(ctx, token);
		const { appt, side } = await load(ctx, viewer, id);
		if (side !== 'lab') throw new ConvexError('Only the lab can close an appointment.');
		if (appt.status !== 'confirmed') throw new ConvexError('Only a confirmed appointment can be closed.');
		await ctx.db.patch('labAppointments', id, { status: outcome, history: [...appt.history, entry(viewer, outcome === 'completed' ? 'completed' : 'marked missed')] });
		await audit(ctx, viewer, `${outcome}_appointment`, 'labAppointments', id, appt.appointmentNo);
	}
});
