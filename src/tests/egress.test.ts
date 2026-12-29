import { afterEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import { newBackend, staff, type T } from './world';

/**
 * Database reads: live screens read only open work through indexes; lifetime figures come from a
 * snapshot that is recalculated at most every five minutes. These tests pin both halves.
 */
afterEach(() => vi.useRealTimers());

type Status = 'requested' | 'confirmed' | 'processing' | 'delivered' | 'cancelled';

async function setup(t: T) {
	const admin = await staff(t, 'lab_admin', 'Lab Manager');
	const ids = await t.run(async (ctx) => {
		const patientId = await ctx.db.insert('patients', {
			patientNo: 'GBP-E-1', firstName: 'Ada', lastName: 'Eze', gender: 'Female', dob: '1990-01-01', phone: '+2348000000001',
			source: 'walk_in', consentToMessaging: false, searchText: 'ada eze'
		});
		const clinicId = await ctx.db.insert('clinics', {
			code: 'CLN-1', name: 'Medirest', facilityType: 'Clinic', registrationBody: 'MOH', registrationNumber: 'R-1', medicalDirector: 'Dr A',
			medicalDirectorLicense: 'L-1', email: 'c@x.ng', phone: '08000000000', address: 'Lagos', state: 'Lagos', contactPerson: 'A',
			billingMode: 'patient_pays', tier: 'standard', status: 'active', source: 'onboarded'
		});
		const testId = await ctx.db.insert('tests', {
			code: 'FBC', name: 'Full blood count', category: 'Haematology', department: 'Laboratory', sampleType: 'Blood', price: 1000,
			turnaroundHours: 24, active: true, reportStyle: 'parameters', parameters: []
		});
		return { patientId, clinicId, testId };
	});
	const order = (status: Status, total: number, clinic = false) =>
		t.run((ctx) =>
			ctx.db.insert('orders', {
				orderNo: `O-${Math.random().toString(36).slice(2, 8)}`, patientId: ids.patientId, clinicId: clinic ? ids.clinicId : undefined,
				source: clinic ? 'partner' : 'walk_in', priority: 'routine',
				items: [{ testId: ids.testId as Id<'tests'>, code: 'FBC', name: 'Full blood count', category: 'Haematology', price: total, discountAmount: 0, net: total }],
				subtotal: total, itemDiscountTotal: 0, orderDiscountAmount: 0, total, amountPaid: 0, status, paymentStatus: 'unpaid',
				createdBy: admin.userId, createdByName: 'Test', timeline: [{ status, at: Date.now(), by: 'Test' }]
			})
		);
	return { admin, ...ids, order };
}

describe('database reads', () => {
	test('sidebar counts include open work only, per lab and per clinic', async () => {
		const t = newBackend();
		const w = await setup(t);
		await w.order('requested', 1000);
		await w.order('requested', 1000, true);
		await w.order('processing', 1000, true);
		await w.order('delivered', 1000, true);
		await w.order('cancelled', 1000);
		expect(await t.query(api.orders.counts, { token: w.admin.token })).toEqual({ requested: 2, processing: 1 });

		const clinicUser = await staff(t, 'clinic_admin', 'Clinic Admin');
		await t.run((ctx) => ctx.db.patch(clinicUser.userId, { clinicId: w.clinicId }));
		expect(await t.query(api.orders.counts, { token: clinicUser.token })).toEqual({ requested: 1, processing: 1 });
	});

	test('order lists leave out the timeline and respect the cap', async () => {
		const t = newBackend();
		const w = await setup(t);
		for (let i = 0; i < 5; i++) await w.order('confirmed', 1000);
		const rows = await t.query(api.orders.list, { token: w.admin.token, limit: 3 });
		expect(rows).toHaveLength(3);
		expect(rows.every((r) => !('timeline' in r))).toBe(true);
		expect(rows[0].patientName).toBe('Ada Eze');
	});

	test('lifetime figures come from the snapshot, which recalculates at most every five minutes', async () => {
		vi.useFakeTimers();
		const t = newBackend();
		const w = await setup(t);
		await w.order('delivered', 4000, true);
		await w.order('requested', 1500);

		// Before any snapshot: live queues are right, lifetime figures are empty.
		let d = await t.query(api.dashboard.lab, { token: w.admin.token });
		expect(d.computedAt).toBeNull();
		expect(d.kpis.awaitingConfirmation).toBe(1);

		expect(await t.mutation(api.dashboard.refreshLab, { token: w.admin.token })).toBe(true);
		expect(await t.mutation(api.dashboard.refreshLab, { token: w.admin.token })).toBe(false); // fresh: no second full read
		d = await t.query(api.dashboard.lab, { token: w.admin.token });
		expect(d.status).toMatchObject({ requested: 1, delivered: 1 });
		expect(d.kpis.completed).toBe(1);
		expect(d.topTests[0]).toMatchObject({ code: 'FBC', count: 2 });
		expect(d.clinicVolume[0]).toMatchObject({ name: 'Medirest', orders: 1, billed: 4000 });
		expect(d.recent).toHaveLength(2);

		const clinics = await t.query(api.clinics.list, { token: w.admin.token });
		expect(clinics[0].stats).toMatchObject({ orders: 1, completed: 1, billed: 4000 });

		// New work shows up live; lifetime totals wait for the next recalculation.
		await w.order('requested', 2000, true);
		d = await t.query(api.dashboard.lab, { token: w.admin.token });
		expect(d.kpis.awaitingConfirmation).toBe(2);
		expect(d.clinicVolume[0].orders).toBe(1);
		vi.advanceTimersByTime(6 * 60_000);
		expect(await t.mutation(api.dashboard.refreshLab, { token: w.admin.token })).toBe(true);
		d = await t.query(api.dashboard.lab, { token: w.admin.token });
		expect(d.clinicVolume[0].orders).toBe(2);
	});

	test('the daily workflow recalculates the figures', async () => {
		const t = newBackend();
		const w = await setup(t);
		await w.order('delivered', 4000);
		const res = await t.mutation(internal.workflows.refreshFigures, {});
		expect(res.affected).toBe(1);
		const d = await t.query(api.dashboard.lab, { token: w.admin.token });
		expect(d.computedAt).toBeTypeOf('number');
		expect(d.status.delivered).toBe(1);
	});

	test('only lab staff can read or refresh the figures', async () => {
		const t = newBackend();
		const patient = await staff(t, 'patient', 'Patient');
		await expect(t.mutation(api.dashboard.refreshLab, { token: patient.token })).rejects.toThrow(/permission/);
		await expect(t.query(api.dashboard.lab, { token: patient.token })).rejects.toThrow(/permission/);
	});
});
