import { afterEach, describe, expect, test, vi } from 'vitest';
import { api } from '../convex/_generated/api';
import { newBackend, staff, type T } from './world';

afterEach(() => vi.unstubAllEnvs());

async function invoice(t: T) {
	const { userId } = await staff(t, 'accountant');
	return t.run(async (ctx) => {
		const patientId = await ctx.db.insert('patients', {
			patientNo: 'GBP-T-1', firstName: 'Ada', lastName: 'Obi', gender: 'female', dob: '1990-01-01', phone: '+2348000000000',
			source: 'walk_in', consentToMessaging: false, searchText: 'ada obi'
		});
		const orderId = await ctx.db.insert('orders', {
			orderNo: 'O-1', patientId, source: 'walk_in', priority: 'routine', items: [], subtotal: 5000, itemDiscountTotal: 0,
			orderDiscountAmount: 0, total: 5000, amountPaid: 0, status: 'confirmed', paymentStatus: 'unpaid',
			createdBy: userId, createdByName: 'Test', timeline: []
		});
		await ctx.db.insert('invoices', {
			invoiceNo: 'INV-1', orderId, patientId, billTo: 'patient', subtotal: 5000, discount: 0, total: 5000,
			amountPaid: 0, status: 'unpaid', payToken: 'pay-token', dueDate: '2030-01-01'
		});
		return 'pay-token';
	});
}

const amountPaid = (t: T) => t.run(async (ctx) => (await ctx.db.query('invoices').first())?.amountPaid);

describe('a live system (DEMO_MODE unset)', () => {
	test('refuses to load demo data, even while empty', async () => {
		vi.stubEnv('DEMO_MODE', '');
		const t = newBackend();
		await expect(t.mutation(api.seed.demo, {})).rejects.toThrow(/turned off/);
		expect(await t.query(api.seed.status, {})).toMatchObject({ hasUsers: false, demoAllowed: false });
	});

	test('nobody can mark an invoice paid without paying', async () => {
		vi.stubEnv('DEMO_MODE', '');
		vi.stubEnv('PAYSTACK_SECRET_KEY', '');
		const t = newBackend();
		const payToken = await invoice(t);
		await expect(t.mutation(api.billing.payTestMode, { payToken, channel: 'payment_link' })).rejects.toThrow(/not available yet/);
		expect(await amountPaid(t)).toBe(0);
		expect(await t.query(api.billing.publicInvoice, { payToken })).toMatchObject({ gateway: 'none' });
	});

	test('only the exact value "true" turns demo mode on', async () => {
		vi.stubEnv('DEMO_MODE', '1');
		const t = newBackend();
		await expect(t.mutation(api.seed.demo, {})).rejects.toThrow(/turned off/);
	});
});

describe('a local demo system (DEMO_MODE=true)', () => {
	test('offers the sandbox payment', async () => {
		vi.stubEnv('DEMO_MODE', 'true');
		vi.stubEnv('PAYSTACK_SECRET_KEY', '');
		const t = newBackend();
		const payToken = await invoice(t);
		expect(await t.query(api.billing.publicInvoice, { payToken })).toMatchObject({ gateway: 'test' });
		expect(await t.query(api.seed.status, {})).toMatchObject({ demoAllowed: true });
	});
});
