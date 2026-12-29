import { describe, expect, test } from 'vitest';
import { api } from '../convex/_generated/api';
import { newBackend, staff } from './world';

const application = (n: number) => ({
	name: `Test Clinic ${n}`,
	facilityType: 'Clinic',
	registrationBody: 'State Ministry of Health',
	registrationNumber: `REG-${n}`,
	medicalDirector: 'Dr. Test',
	medicalDirectorLicense: `MDCN-${n}`,
	email: `clinic${n}@example.test`,
	phone: '+2348000000000',
	address: '1 Test Road',
	state: 'Lagos',
	contactPerson: 'Test Person'
});

describe('public endpoint hardening', () => {
	test('the signed-out partner application form is rate limited', async () => {
		const t = newBackend();
		for (let n = 0; n < 20; n++) await t.mutation(api.clinics.apply, application(n));
		await expect(t.mutation(api.clinics.apply, application(99))).rejects.toThrow(/try again in an hour/);
		expect(await t.run((ctx) => ctx.db.query('clinics').collect())).toHaveLength(20);
	});

	test('over-long application fields are refused', async () => {
		const t = newBackend();
		await expect(t.mutation(api.clinics.apply, { ...application(1), address: 'x'.repeat(301) })).rejects.toThrow(/too long/);
	});

	test('the notification feed never returns more than 100 items', async () => {
		const t = newBackend();
		const u = await staff(t, 'receptionist');
		await t.run(async (ctx) => {
			for (let i = 0; i < 120; i++) await ctx.db.insert('notifications', { userId: u.userId, title: `n${i}`, body: '', kind: 'test', read: true });
		});
		const res = await t.query(api.notifications.mine, { token: u.token, limit: 10_000 });
		expect(res.items).toHaveLength(100);
	});
});
