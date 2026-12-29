import { afterEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import { getDoc, makeWorld, newBackend, staff, type T } from './world';
import { vapidHeader } from '../convex/push';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
});

const titlesFor = async (t: T, userId: Id<'users'>) =>
	(await t.run((ctx) => ctx.db.query('notifications').withIndex('by_user_read', (q) => q.eq('userId', userId)).collect())).map((n) => n.title);

async function appointment(t: T, patientId: Id<'patients'>, createdBy: Id<'users'>, status: 'requested' | 'confirmed', at: number) {
	return t.run((ctx) =>
		ctx.db.insert('labAppointments', {
			appointmentNo: `APT-${Math.random().toString(36).slice(2, 7)}`,
			patientId,
			testIds: [],
			type: 'sample_collection',
			scheduledAt: at,
			status,
			proposedBy: 'lab',
			history: [],
			createdBy
		})
	);
}

describe('workflow manager', () => {
	test('only administrators can start or view workflows', async () => {
		const t = newBackend();
		const desk = await staff(t, 'receptionist');
		await expect(t.mutation(api.workflows.runNow, { token: desk.token })).rejects.toThrow(/permission/);
		await expect(t.query(api.workflows.overview, { token: desk.token })).rejects.toThrow(/permission/);
	});

	test('Run now records a run, executes every step and refuses a duplicate while it runs', async () => {
		vi.useFakeTimers();
		const t = newBackend();
		const admin = await staff(t, 'lab_admin', 'Lab Manager');
		const [runId] = await t.mutation(api.workflows.runNow, { token: admin.token, workflow: 'daily_operations' });
		await expect(t.mutation(api.workflows.runNow, { token: admin.token, workflow: 'daily_operations' })).rejects.toThrow(/already running/);
		await t.finishAllScheduledFunctions(vi.runAllTimers);

		const run = (await t.run((ctx) => ctx.db.get('workflowRuns', runId)))!;
		expect(run).toMatchObject({ status: 'succeeded', trigger: 'manual', triggeredByName: 'Lab Manager' });
		expect(run.steps.map((s) => s.status)).toEqual(['succeeded', 'succeeded', 'succeeded', 'succeeded', 'succeeded']);
		const overview = await t.query(api.workflows.overview, { token: admin.token });
		expect(overview.workflows.find((w) => w.name === 'daily_operations')?.last?._id).toBe(runId);
		const audit = await t.run((ctx) => ctx.db.query('auditLogs').collect());
		expect(audit.some((a) => a.action === 'run_workflow')).toBe(true);
	});

	test('reminds confirmed appointments in the next 24 hours exactly once', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const portal = await staff(t, 'patient', 'Patient');
		await t.run((ctx) => ctx.db.patch(portal.userId, { patientId: w.selfPay }));
		const soon = await appointment(t, w.selfPay, w.admin.userId, 'confirmed', Date.now() + 3 * HOUR);
		const later = await appointment(t, w.selfPay, w.admin.userId, 'confirmed', Date.now() + 3 * DAY);

		expect((await t.mutation(internal.workflows.appointmentReminders, {})).affected).toBe(1);
		expect((await t.mutation(internal.workflows.appointmentReminders, {})).affected).toBe(0);
		expect((await getDoc(t, soon)).remindedAt).toBeTypeOf('number');
		expect((await getDoc(t, later)).remindedAt).toBeUndefined();
		expect(await titlesFor(t, portal.userId)).toEqual(['Appointment reminder']);
	});

	test('expires requests whose time passed and flags past appointments without an outcome', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const desk = await staff(t, 'receptionist', 'Front Desk');
		const stale = await appointment(t, w.selfPay, w.admin.userId, 'requested', Date.now() - HOUR);
		await appointment(t, w.selfPay, w.admin.userId, 'confirmed', Date.now() - DAY);

		expect((await t.mutation(internal.workflows.expireRequests, {})).affected).toBe(1);
		expect(await getDoc(t, stale)).toMatchObject({ status: 'cancelled' });
		expect((await t.mutation(internal.workflows.appointmentFollowup, {})).affected).toBe(1);
		expect(await titlesFor(t, desk.userId)).toEqual(expect.arrayContaining(['Appointment request expired', 'Appointments need an outcome']));
	});

	test('removes expired public offers but keeps live ones', async () => {
		const t = newBackend();
		const ids = await t.run(async (ctx) => {
			const base = { category: 'Haematology', department: 'Laboratory', sampleType: 'Blood', price: 5000, turnaroundHours: 6, reportStyle: 'parameters' as const, active: true, parameters: [] };
			const old = await ctx.db.insert('tests', { ...base, code: 'OLD', name: 'Old offer', discountType: 'percent', discountValue: 10, discountUntil: '2020-01-01' });
			const live = await ctx.db.insert('tests', { ...base, code: 'LIVE', name: 'Live offer', discountType: 'percent', discountValue: 10, discountUntil: '2099-01-01' });
			return { old, live };
		});
		expect((await t.mutation(internal.workflows.expireOffers, {})).affected).toBe(1);
		expect((await getDoc(t, ids.old)).discountType).toBeUndefined();
		expect((await getDoc(t, ids.live)).discountValue).toBe(10);
	});

	test('sends one overdue-invoice digest to accounts', async () => {
		const t = newBackend();
		const accounts = await staff(t, 'accountant', 'Accounts');
		await t.run(async (ctx) => {
			const patientId = await ctx.db.insert('patients', {
				patientNo: 'GBP-W-1', firstName: 'Ada', lastName: 'Obi', gender: 'female', dob: '1990-01-01', phone: '+2348000000000',
				source: 'walk_in', consentToMessaging: false, searchText: 'ada obi'
			});
			const orderId = await ctx.db.insert('orders', {
				orderNo: 'O-1', patientId, source: 'walk_in', priority: 'routine', items: [], subtotal: 5000, itemDiscountTotal: 0,
				orderDiscountAmount: 0, total: 5000, amountPaid: 0, status: 'confirmed', paymentStatus: 'unpaid',
				createdBy: accounts.userId, createdByName: 'Test', timeline: []
			});
			for (const [n, due] of [['1', '2020-01-01'], ['2', '2099-01-01']]) {
				await ctx.db.insert('invoices', {
					invoiceNo: `INV-${n}`, orderId, patientId, billTo: 'patient', subtotal: 5000, discount: 0, total: 5000,
					amountPaid: 1000, status: 'partial', payToken: `pay-${n}`, dueDate: due
				});
			}
		});
		const res = await t.mutation(internal.workflows.overdueInvoices, {});
		expect(res.affected).toBe(1);
		expect(res.detail).toContain('4,000.00');
		expect(await titlesFor(t, accounts.userId)).toEqual(['Overdue invoices']);
	});

	test('security clean-up deletes expired sessions and reset links but keeps live ones and active lockouts', async () => {
		const t = newBackend();
		const live = await staff(t, 'lab_admin');
		await t.run(async (ctx) => {
			await ctx.db.insert('sessions', { userId: live.userId, token: 'old', expiresAt: Date.now() - 1000 });
			await ctx.db.insert('passwordResets', { userId: live.userId, tokenHash: 'h', expiresAt: Date.now() - 2 * DAY });
			await ctx.db.insert('passwordResets', { userId: live.userId, tokenHash: 'recent', expiresAt: Date.now() - 1000 });
			await ctx.db.insert('signInThrottle', { email: 'a@x', failures: 3, firstFailureAt: 0, updatedAt: Date.now() - 2 * DAY });
			await ctx.db.insert('signInThrottle', { email: 'b@x', failures: 9, firstFailureAt: 0, updatedAt: Date.now() - 2 * DAY, lockedUntil: Date.now() + DAY });
		});
		const res = await t.mutation(internal.workflows.cleanupAuth, {});
		expect(res.affected).toBe(3);
		const left = await t.run(async (ctx) => ({
			sessions: (await ctx.db.query('sessions').collect()).map((s) => s.token),
			throttles: (await ctx.db.query('signInThrottle').collect()).map((s) => s.email)
		}));
		expect(left).toEqual({ sessions: [live.token], throttles: ['b@x'] });
	});
});

describe('device alerts', () => {
	test('a signed-in user can subscribe and unsubscribe only their own browser', async () => {
		const t = newBackend();
		const a = await staff(t, 'receptionist');
		const b = await staff(t, 'accountant');
		const endpoint = 'https://push.example.test/abc';
		await expect(t.mutation(api.push.subscribe, { token: a.token, endpoint: 'http://insecure.test/x' })).rejects.toThrow(/Invalid push endpoint/);
		await t.mutation(api.push.subscribe, { token: a.token, endpoint });
		await t.mutation(api.push.subscribe, { token: a.token, endpoint });
		await t.mutation(api.push.unsubscribe, { token: b.token, endpoint });
		expect(await t.run((ctx) => ctx.db.query('pushSubscriptions').collect())).toHaveLength(1);
		await t.mutation(api.push.unsubscribe, { token: a.token, endpoint });
		expect(await t.run((ctx) => ctx.db.query('pushSubscriptions').collect())).toHaveLength(0);
	});

	test('no public key is offered until VAPID keys are configured', async () => {
		const t = newBackend();
		expect(await t.query(api.push.publicKey, {})).toBeNull();
		vi.stubEnv('VAPID_PUBLIC_KEY', 'BPub');
		vi.stubEnv('VAPID_PRIVATE_KEY', 'priv');
		vi.stubEnv('VAPID_SUBJECT', 'mailto:ops@example.test');
		expect(await t.query(api.push.publicKey, {})).toBe('BPub');
	});

	test('VAPID header is a valid ES256 JWT for the push service origin', async () => {
		// A throwaway key pair generated for this run only: no key is stored in the repository.
		const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
		const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
		const pub = b64(await crypto.subtle.exportKey('raw', pair.publicKey));
		vi.stubEnv('VAPID_PUBLIC_KEY', pub);
		vi.stubEnv('VAPID_PRIVATE_KEY', (await crypto.subtle.exportKey('jwk', pair.privateKey)).d as string);
		vi.stubEnv('VAPID_SUBJECT', 'mailto:ops@example.test');
		const header = await vapidHeader('https://fcm.googleapis.com/fcm/send/abc');
		const [, jwt, k] = header.match(/^vapid t=([^,]+), k=(.+)$/) ?? [];
		expect(k).toBe(pub);
		const [h, c, sig] = jwt.split('.');
		const dec = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (ch) => ch.charCodeAt(0));
		expect(JSON.parse(new TextDecoder().decode(dec(c)))).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'mailto:ops@example.test' });
		const key = await crypto.subtle.importKey('raw', dec(pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
		expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, dec(sig), new TextEncoder().encode(`${h}.${c}`))).toBe(true);
	});
});
