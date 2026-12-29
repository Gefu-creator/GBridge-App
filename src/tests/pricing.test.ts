import { describe, expect, test } from 'vitest';
import { api } from '../convex/_generated/api';
import type { Doc } from '../convex/_generated/dataModel';
import { quote, testPrice } from '../convex/lib/pricing';
import { getDoc, isoIn, makeWorld, newBackend, staff, visit, type T } from './world';

const addTest = (t: T, price: number, extra: Partial<Doc<'tests'>> = {}) =>
	t.run((ctx) =>
		ctx.db.insert('tests', {
			code: 'FBC',
			name: 'Full Blood Count',
			category: 'Haematology',
			department: 'Haematology',
			sampleType: 'Whole blood',
			price,
			turnaroundHours: 6,
			reportStyle: 'parameters',
			parameters: [],
			active: true,
			...extra
		})
	);

const line = { testId: 'a', code: 'FBC', name: 'Full Blood Count', category: 'Haematology', price: 10_000 };

describe('catalogue discounts', () => {
	test('take a percentage or an amount, and stop after the last day', () => {
		expect(testPrice({ price: 10_000, discountType: 'percent', discountValue: 15 })).toMatchObject({ off: 1500, net: 8500, badge: '15% off' });
		expect(testPrice({ price: 10_000, discountType: 'amount', discountValue: 2500 })).toMatchObject({ off: 2500, net: 7500 });
		expect(testPrice({ price: 10_000, discountType: 'percent', discountValue: 15, discountUntil: isoIn(-1) })).toMatchObject({ off: 0, net: 10_000 });
		expect(testPrice({ price: 10_000, discountType: 'percent', discountValue: 15, discountUntil: isoIn(0) })).toMatchObject({ off: 1500 });
		expect(testPrice({ price: 10_000 })).toMatchObject({ off: 0, net: 10_000, badge: undefined });
	});

	test('do not stack with a partner rule: the bigger saving wins', () => {
		const rule = (value: number) => [{ scope: 'all' as const, type: 'percent' as const, value, active: true }];
		const offer = { ...line, discountType: 'percent' as const, discountValue: 10 };
		expect(quote([offer], rule(20)).items[0]).toMatchObject({ discountAmount: 2000, net: 8000, discountSource: 'Partner rate (all tests)' });
		expect(quote([offer], rule(5)).items[0]).toMatchObject({ discountAmount: 1000, net: 9000, discountSource: 'GBridge offer' });
		// A deliberate adjustment at the desk replaces both.
		expect(quote([offer], rule(20), { items: { a: { type: 'amount', value: 500 } } }).items[0]).toMatchObject({ discountAmount: 500, discountSource: 'GBridge adjustment' });
		expect(Object.keys(quote([offer]).items[0])).not.toContain('discountUntil');
	});

	test('are set by an administrator only and recorded in the audit trail', async () => {
		const t = newBackend();
		const admin = await staff(t, 'lab_admin', 'Lab Manager');
		const desk = await staff(t, 'receptionist');
		const id = await addTest(t, 5000);
		const set = (token: string, price: number, discount: { type: 'percent' | 'amount'; value: number } | null) =>
			t.mutation(api.catalog.setPricing, { token, id, price, discount });

		await expect(set(desk.token, 6000, null)).rejects.toThrow(/permission/i);
		await expect(set(admin.token, 6000, { type: 'percent', value: 101 })).rejects.toThrow(/100%/);
		await expect(set(admin.token, 6000, { type: 'amount', value: 6001 })).rejects.toThrow(/more than the price/);
		await expect(set(admin.token, -1, null)).rejects.toThrow(/zero or more/);

		await set(admin.token, 6000, { type: 'amount', value: 1000 });
		expect(await getDoc(t, id)).toMatchObject({ price: 6000, discountType: 'amount', discountValue: 1000 });
		const log = await t.run((ctx) => ctx.db.query('auditLogs').collect());
		expect(log.map((l) => l.action)).toContain('update_test_price');

		await set(admin.token, 7000, null);
		expect((await getDoc(t, id)).discountValue).toBeUndefined();
		expect((await getDoc(t, id)).price).toBe(7000);
	});

	test('reach a new hospital lab request and its bill', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const id = await addTest(t, 4000, { discountType: 'percent', discountValue: 25 });
		const visitId = await visit(t, w, w.selfPay);
		const { orderId } = await t.mutation(api.hospital.labs.request, { token: w.doctor.token, patientId: w.selfPay, testIds: [id], visitId, priority: 'routine' });
		expect(await getDoc(t, orderId)).toMatchObject({ subtotal: 4000, itemDiscountTotal: 1000, total: 3000 });
		const bill = await t.run((ctx) => ctx.db.query('hospitalBills').withIndex('by_visit', (q) => q.eq('visitId', visitId)).first());
		expect(bill?.lines.find((i) => i.description.startsWith('Lab:'))).toMatchObject({ unitPrice: 3000 });
	});
});
