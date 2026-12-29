import { afterEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '../convex/_generated/api';
import type { Doc } from '../convex/_generated/dataModel';
import { hashPassword } from '../convex/lib/server';
import { currentStep, totpAt } from '../convex/lib/totp';
import { newBackend, staff, type T } from './world';

const PASSWORD = 'Correct-horse-1';
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

afterEach(() => vi.useRealTimers());

async function account(t: T, role: Doc<'users'>['role'] = 'doctor', extra: Partial<Doc<'users'>> = {}) {
	const email = `${role}@test.local`;
	const id = await t.run(async (ctx) =>
		ctx.db.insert('users', {
			email,
			name: role,
			role,
			salt: 'salt',
			passwordHash: await hashPassword(PASSWORD, 'salt'),
			status: 'active',
			mustChangePassword: false,
			...extra
		})
	);
	return { id, email };
}

const login = (t: T, email: string, password = PASSWORD) => t.mutation(api.auth.login, { email, password });
const wrong = (t: T, email: string) => login(t, email, 'wrong-password-9');
const failTimes = async (t: T, email: string, n: number) => {
	for (let i = 0; i < n; i++) await wrong(t, email);
};
const audits = (t: T, action: string) => t.run(async (ctx) => (await ctx.db.query('auditLogs').collect()).filter((a) => a.action === action));
const code = () => totpAt(SECRET, currentStep());

async function signIn(t: T, email: string) {
	const res = await login(t, email);
	if (!res.ok || res.twoFactor) throw new Error('expected a session');
	return res.token;
}

describe('password lockout', () => {
	test('locks on the fifth wrong password, even for the right one', async () => {
		const t = newBackend();
		const { email } = await account(t);
		expect(await wrong(t, email)).toEqual({ ok: false, error: 'Invalid email or password.' });
		await failTimes(t, email, 1);
		expect(await wrong(t, email)).toMatchObject({ error: expect.stringContaining('2 attempts left') });
		await failTimes(t, email, 1);
		expect(await wrong(t, email)).toMatchObject({ error: expect.stringContaining('Try again in 15 minutes') });
		expect(await login(t, email)).toMatchObject({ ok: false, error: expect.stringContaining('Too many failed sign-in attempts') });
		expect(await audits(t, 'sign_in_locked')).toHaveLength(1);
		const mail = await t.run((ctx) => ctx.db.query('messages').collect());
		expect(mail.map((m) => m.to)).toContain(email);
	});

	test('unknown addresses get exactly the same answers', async () => {
		const t = newBackend();
		const { email } = await account(t);
		for (let i = 0; i < 6; i++) expect(await wrong(t, 'nobody@test.local')).toEqual(await wrong(t, email));
	});

	test('email case and spaces do not reset the count', async () => {
		const t = newBackend();
		const { email } = await account(t);
		await failTimes(t, email, 3);
		await wrong(t, ` ${email.toUpperCase()} `);
		await wrong(t, email);
		expect((await login(t, email)).ok).toBe(false);
	});

	test('the lock expires, and old failures are forgotten', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-06-01T09:00:00Z'));
		const t = newBackend();
		const { email } = await account(t);
		await failTimes(t, email, 5);
		vi.setSystemTime(new Date('2026-06-01T09:14:00Z'));
		expect((await login(t, email)).ok).toBe(false);
		vi.setSystemTime(new Date('2026-06-01T09:16:00Z'));
		expect((await login(t, email)).ok).toBe(true);

		await failTimes(t, email, 4);
		vi.setSystemTime(new Date('2026-06-01T09:40:00Z'));
		expect(await wrong(t, email)).toEqual({ ok: false, error: 'Invalid email or password.' });
	});

	test('a successful sign-in resets the count', async () => {
		const t = newBackend();
		const { email } = await account(t);
		await failTimes(t, email, 4);
		expect((await login(t, email)).ok).toBe(true);
		await failTimes(t, email, 4);
		expect((await login(t, email)).ok).toBe(true);
	});

	test('admins unlock from either console; others cannot', async () => {
		const t = newBackend();
		const { id, email } = await account(t);
		const labAdmin = await staff(t, 'lab_admin');
		const medical = await staff(t, 'hospital_admin');
		const nurse = await staff(t, 'nurse');

		await failTimes(t, email, 5);
		const listed = await t.query(api.hospital.common.directory, { token: medical.token });
		expect(listed.find((u) => u._id === id)?.lockedUntil).toBeTypeOf('number');
		await expect(t.mutation(api.hospital.common.unlockStaff, { token: nurse.token, id })).rejects.toThrow(/role does not allow/);
		await t.mutation(api.hospital.common.unlockStaff, { token: medical.token, id });
		expect((await login(t, email)).ok).toBe(true);

		await failTimes(t, email, 5);
		await t.mutation(api.admin.unlockUser, { token: labAdmin.token, id });
		expect((await login(t, email)).ok).toBe(true);
	});

	test('wrong two-step codes count too, and a right password does not clear them', async () => {
		const t = newBackend();
		const { email } = await account(t, 'doctor', { totpEnabled: true, totpSecret: SECRET });
		const start = async () => {
			const res = await login(t, email);
			if (!res.ok || !res.twoFactor) throw new Error('expected a challenge');
			return res.challenge;
		};
		const bad = (challenge: string) => t.mutation(api.auth.verifyTwoFactor, { challenge, code: 'AAAA-AAAA' });

		let challenge = await start();
		for (let i = 0; i < 3; i++) expect(await bad(challenge)).toMatchObject({ ok: false, restart: false });
		challenge = await start(); // a fresh password entry must not give five more guesses
		await bad(challenge);
		expect(await bad(challenge)).toMatchObject({ ok: false, restart: true, error: expect.stringContaining('Too many failed') });
		expect((await login(t, email)).ok).toBe(false);
	});
});

describe('required two-step sign-in', () => {
	const sensitive = ['super_admin', 'lab_admin', 'lab_scientist', 'pathologist', 'radiologist', 'hospital_admin', 'nhis_officer'] as const;

	test('sensitive roles can sign in but can do nothing until they set it up', async () => {
		for (const role of sensitive) {
			const t = newBackend();
			const { email } = await account(t, role);
			const token = await signIn(t, email);
			expect(await t.query(api.auth.me, { token })).toMatchObject({ twoFactorRequired: true, twoFactorSetupRequired: true });
			await expect(t.mutation(api.auth.updateProfile, { token, name: 'New name' })).rejects.toThrow(/Set up two-step sign-in/);
			expect(await t.query(api.notifications.mine, { token })).toEqual({ items: [], unread: 0 });
		}
	});

	test('hospital and admin data is refused server-side before setup', async () => {
		const t = newBackend();
		const md = await account(t, 'hospital_admin');
		const boss = await account(t, 'super_admin');
		const mdToken = await signIn(t, md.email);
		const bossToken = await signIn(t, boss.email);
		await expect(t.query(api.hospital.nhis.dashboard, { token: mdToken })).rejects.toThrow(/Set up two-step sign-in/);
		await expect(t.query(api.admin.users, { token: bossToken })).rejects.toThrow(/Set up two-step sign-in/);
	});

	test('setting it up opens the account and signs out other devices', async () => {
		const t = newBackend();
		const { email } = await account(t, 'nhis_officer');
		const other = await signIn(t, email);
		const token = await signIn(t, email);
		const { secret } = await t.mutation(api.auth.startTwoFactorSetup, { token });
		const { recoveryCodes } = await t.mutation(api.auth.confirmTwoFactorSetup, { token, code: await totpAt(secret, currentStep()) });
		expect(recoveryCodes).toHaveLength(10);
		expect(await t.query(api.auth.me, { token })).toMatchObject({ twoFactorRequired: true, twoFactorSetupRequired: false });
		await expect(t.query(api.hospital.nhis.dashboard, { token })).resolves.toBeTruthy();
		expect(await t.query(api.auth.me, { token: other })).toBeNull();
		await expect(t.mutation(api.auth.disableTwoFactor, { token, password: PASSWORD })).rejects.toThrow(/cannot be turned off/);
	});

	test('other roles are not forced, and may still turn it off', async () => {
		const t = newBackend();
		const { email } = await account(t, 'doctor', { totpEnabled: true, totpSecret: SECRET });
		const nurse = await account(t, 'nurse');
		const nurseToken = await signIn(t, nurse.email);
		expect(await t.query(api.auth.me, { token: nurseToken })).toMatchObject({ twoFactorRequired: false, twoFactorSetupRequired: false });

		const res = await login(t, email);
		if (!res.ok || !res.twoFactor) throw new Error('expected a challenge');
		const done = await t.mutation(api.auth.verifyTwoFactor, { challenge: res.challenge, code: await code() });
		if (!done.ok) throw new Error(done.error);
		await t.mutation(api.auth.disableTwoFactor, { token: done.token, password: PASSWORD });
		expect(await t.query(api.auth.me, { token: done.token })).toMatchObject({ twoFactorEnabled: false });
	});

	test('only a super admin can turn the rule off', async () => {
		const t = newBackend();
		const labAdmin = await staff(t, 'lab_admin');
		const boss = await staff(t, 'super_admin');
		const set = (token: string, value: unknown) => t.mutation(api.admin.saveSettings, { token, key: 'security', value });
		await expect(set(labAdmin.token, { requireTwoFactor: false })).rejects.toThrow(/permission/);
		await expect(set(boss.token, { requireTwoFactor: 'no' })).rejects.toThrow(/Invalid security setting/);
		await set(boss.token, { requireTwoFactor: false });

		const md = await account(t, 'hospital_admin');
		const token = await signIn(t, md.email);
		expect(await t.query(api.auth.me, { token })).toMatchObject({ twoFactorRequired: false, twoFactorSetupRequired: false });
		await expect(t.query(api.hospital.nhis.dashboard, { token })).resolves.toBeTruthy();
	});

	test('the command-line reset clears two-step sign-in, sessions and locks', async () => {
		const t = newBackend();
		const { email } = await account(t, 'super_admin', { totpEnabled: true, totpSecret: SECRET });
		await failTimes(t, email, 5);
		await t.mutation(internal.auth.resetTwoFactorByEmail, { email });
		const token = await signIn(t, email);
		expect(await t.query(api.auth.me, { token })).toMatchObject({ twoFactorEnabled: false, twoFactorSetupRequired: true });
	});
});
