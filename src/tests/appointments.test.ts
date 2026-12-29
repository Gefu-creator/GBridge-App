import { describe, expect, test } from 'vitest';
import { api } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import { getDoc, makeWorld, newBackend, staff, type T } from './world';

const HOUR = 3_600_000;
const inHours = (h: number) => Date.now() + h * HOUR;

async function portalFor(t: T, patientId: Id<'patients'>) {
	const account = await staff(t, 'patient', 'Simon Rotimi');
	await t.run((ctx) => ctx.db.patch(account.userId, { patientId }));
	return account;
}

async function setup() {
	const t = newBackend();
	const w = await makeWorld(t);
	const desk = await staff(t, 'receptionist', 'Front Desk');
	const patient = await portalFor(t, w.selfPay);
	return { t, w, desk, patient };
}

const notesFor = async (t: T, userId: Id<'users'>) =>
	(await t.run((ctx) => ctx.db.query('notifications').withIndex('by_user_read', (q) => q.eq('userId', userId)).collect())).map((n) => n.title);

describe('lab appointments', () => {
	test('a patient books, both sides are told, and only the lab can approve', async () => {
		const { t, desk, patient } = await setup();
		const { id } = await t.mutation(api.appointments.book, { token: patient.token, testIds: [], type: 'sample_collection', scheduledAt: inHours(48) });

		expect(await notesFor(t, patient.userId)).toContain('Appointment request sent');
		expect(await notesFor(t, desk.userId)).toContain('📅 Appointment to approve');
		expect(await t.query(api.appointments.pending, { token: desk.token })).toBe(1);
		expect(await t.query(api.appointments.pending, { token: patient.token })).toBe(0);
		await expect(t.mutation(api.appointments.respond, { token: patient.token, id, accept: true })).rejects.toThrow(/lab still has to approve/);

		await t.mutation(api.appointments.respond, { token: desk.token, id, accept: true });
		expect((await getDoc(t, id)).status).toBe('confirmed');
		expect(await notesFor(t, patient.userId)).toContain('✅ Appointment confirmed');
		expect(await notesFor(t, desk.userId)).toContain('✅ Appointment confirmed');
	});

	test('the lab schedules, the patient approves, and a new time goes back for approval', async () => {
		const { t, w, desk, patient } = await setup();
		const { id } = await t.mutation(api.appointments.book, { token: desk.token, patientId: w.selfPay, testIds: [], type: 'imaging', scheduledAt: inHours(24) });
		expect(await notesFor(t, patient.userId)).toContain('📅 Please confirm your appointment');
		await expect(t.mutation(api.appointments.respond, { token: desk.token, id, accept: true })).rejects.toThrow(/patient still has to approve/);
		const [mine] = await t.query(api.appointments.list, { token: patient.token });
		expect(mine).toMatchObject({ canApprove: true, proposedBy: 'lab' });

		await t.mutation(api.appointments.respond, { token: patient.token, id, accept: true });
		expect((await getDoc(t, id)).status).toBe('confirmed');

		await t.mutation(api.appointments.reschedule, { token: patient.token, id, scheduledAt: inHours(72) });
		expect(await getDoc(t, id)).toMatchObject({ status: 'requested', proposedBy: 'patient' });
		await t.mutation(api.appointments.respond, { token: desk.token, id, accept: true });
		await t.mutation(api.appointments.close, { token: desk.token, id, outcome: 'completed' });
		expect((await getDoc(t, id)).status).toBe('completed');
	});

	test('keeps other patients out and refuses past or clashing times', async () => {
		const { t, w, desk, patient } = await setup();
		const stranger = await portalFor(t, w.insured);
		const at = inHours(30);
		const { id } = await t.mutation(api.appointments.book, { token: patient.token, testIds: [], type: 'consultation', scheduledAt: at });

		expect(await t.query(api.appointments.list, { token: stranger.token })).toHaveLength(0);
		await expect(t.mutation(api.appointments.cancel, { token: stranger.token, id })).rejects.toThrow(/not found/i);
		// A patient cannot book in someone else's name.
		const other = await t.mutation(api.appointments.book, { token: stranger.token, patientId: w.selfPay, testIds: [], type: 'consultation', scheduledAt: at });
		expect((await getDoc(t, other.id)).patientId).toBe(w.insured);

		await expect(t.mutation(api.appointments.book, { token: patient.token, testIds: [], type: 'imaging', scheduledAt: inHours(-1) })).rejects.toThrow(/future/);
		await expect(t.mutation(api.appointments.book, { token: desk.token, patientId: w.selfPay, testIds: [], type: 'imaging', scheduledAt: at + HOUR / 4 })).rejects.toThrow(/already an appointment/);
		await expect(t.mutation(api.appointments.book, { token: w.pharmacist.token, patientId: w.selfPay, testIds: [], type: 'imaging', scheduledAt: inHours(90) })).rejects.toThrow(/permission/);
	});

	test('the desk records a phone confirmation only for a patient without a login', async () => {
		const { t, w, desk } = await setup();
		const { id } = await t.mutation(api.appointments.book, { token: desk.token, patientId: w.insured, testIds: [], type: 'result_review', scheduledAt: inHours(20) });
		const [row] = await t.query(api.appointments.list, { token: desk.token });
		expect(row).toMatchObject({ canConfirmForPatient: true, canApprove: false });
		await t.mutation(api.appointments.respond, { token: desk.token, id, accept: true });
		expect((await getDoc(t, id)).history.at(-1)?.action).toBe('confirmed by phone');
	});
});
