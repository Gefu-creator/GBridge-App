import { describe, expect, test } from 'vitest';
import { api } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import { getDoc, isoIn, makeWorld, newBackend, visit, type T, type World } from './world';

const movements = (t: T, drugId: Id<'drugs'>) =>
	t.run((ctx) => ctx.db.query('stockMovements').withIndex('by_drug', (q) => q.eq('drugId', drugId)).collect());

/** A doctor prescribes `quantity` capsules of the world's drug during a visit. */
async function prescribe(t: T, w: World, quantity: number, insured = true) {
	const visitId = insured
		? await visit(t, w, w.insured, { payer: 'nhis', enrolmentId: w.enrolment })
		: await visit(t, w, w.selfPay);
	const { id } = await t.mutation(api.hospital.pharmacy.prescribe, {
		token: w.doctor.token,
		patientId: insured ? w.insured : w.selfPay,
		visitId,
		items: [{ drugId: w.drug, dosage: '500mg', frequency: 'TDS', route: 'Oral', days: 5, quantity }]
	});
	return { visitId, rxId: id };
}

describe('dispense', () => {
	test('takes stock, logs the movement and bills the insured patient', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const { visitId, rxId } = await prescribe(t, w, 15);
		const rx = await getDoc(t, rxId);
		expect(rx).toMatchObject({ payer: 'nhis', enrolmentId: w.enrolment, status: 'pending', total: 2250 });

		await t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: rxId, quantities: [10] });
		expect((await getDoc(t, w.drug)).quantity).toBe(90);
		expect(await getDoc(t, rxId)).toMatchObject({ status: 'partially_dispensed', dispensedByName: 'Pharmacist' });

		await t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: rxId, quantities: [5] });
		expect((await getDoc(t, w.drug)).quantity).toBe(85);
		expect((await getDoc(t, rxId)).status).toBe('dispensed');

		const moves = await movements(t, w.drug);
		expect(moves.map((m) => [m.type, m.quantity, m.balance, m.ref])).toEqual([
			['dispense', -10, 90, rx.rxNo],
			['dispense', -5, 85, rx.rxNo]
		]);

		const bills = await t.run((ctx) => ctx.db.query('hospitalBills').withIndex('by_visit', (q) => q.eq('visitId', visitId)).collect());
		expect(bills).toHaveLength(1);
		expect(bills[0]).toMatchObject({ subtotal: 2250, coveredTotal: 2025, patientTotal: 225 });
		expect(bills[0].lines.map((l) => l.description)).toEqual(['Amoxicillin 500mg × 10', 'Amoxicillin 500mg × 5']);
	});

	test('a self-pay patient pays the full drug price', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const { visitId, rxId } = await prescribe(t, w, 6, false);
		await t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: rxId, quantities: [6] });
		const [bill] = await t.run((ctx) => ctx.db.query('hospitalBills').withIndex('by_visit', (q) => q.eq('visitId', visitId)).collect());
		expect(bill).toMatchObject({ subtotal: 900, coveredTotal: 0, patientTotal: 900 });
	});

	test('cannot dispense more than prescribed, more than in stock, or nothing', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const { rxId } = await prescribe(t, w, 150);
		await expect(t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: rxId, quantities: [151] })).rejects.toThrow(/Only 150 of Amoxicillin/);
		await expect(t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: rxId, quantities: [120] })).rejects.toThrow(/Only 100 capsules/);
		await expect(t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: rxId, quantities: [0] })).rejects.toThrow(/Enter a quantity/);
		// A refused dispense changes nothing.
		expect((await getDoc(t, w.drug)).quantity).toBe(100);
		expect(await movements(t, w.drug)).toEqual([]);
		expect((await getDoc(t, rxId)).status).toBe('pending');
	});

	test('refuses an expired batch', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const { rxId } = await prescribe(t, w, 6);
		await t.run((ctx) => ctx.db.patch(w.drug, { expiryDate: isoIn(-1) }));
		await expect(t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: rxId, quantities: [6] })).rejects.toThrow(/has expired/);
	});

	test('cancelled prescriptions cannot be dispensed, and dispensed ones cannot be cancelled', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const a = await prescribe(t, w, 6);
		await t.mutation(api.hospital.pharmacy.cancelPrescription, { token: w.doctor.token, id: a.rxId });
		await expect(t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: a.rxId, quantities: [6] })).rejects.toThrow(/cannot be dispensed/);

		const b = await prescribe(t, w, 6);
		await t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: b.rxId, quantities: [6] });
		await expect(t.mutation(api.hospital.pharmacy.cancelPrescription, { token: w.doctor.token, id: b.rxId })).rejects.toThrow(/not yet dispensed/);
		await expect(t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: b.rxId, quantities: [1] })).rejects.toThrow(/cannot be dispensed/);
	});

	test('only pharmacy staff dispense; only prescribers prescribe', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const { rxId } = await prescribe(t, w, 6);
		await expect(t.mutation(api.hospital.pharmacy.dispense, { token: w.nurse.token, id: rxId, quantities: [6] })).rejects.toThrow(/role does not allow/);
		await expect(
			t.mutation(api.hospital.pharmacy.prescribe, {
				token: w.nurse.token,
				patientId: w.selfPay,
				items: [{ drugId: w.drug, dosage: '500mg', frequency: 'TDS', route: 'Oral', days: 5, quantity: 15 }]
			})
		).rejects.toThrow(/role does not allow/);
	});

	test('dropping to the reorder level alerts the pharmacy once', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const stockAlerts = () => t.run(async (ctx) => (await ctx.db.query('notifications').collect()).filter((n) => n.kind === 'stock'));
		const { rxId } = await prescribe(t, w, 90);
		await t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: rxId, quantities: [70] });
		expect(await stockAlerts()).toEqual([]);
		await t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: rxId, quantities: [15] }); // 30 → 15, below 20
		const alerts = await stockAlerts();
		expect(alerts.map((a) => a.userId).sort()).toEqual([w.admin.userId, w.pharmacist.userId].sort());
		await t.mutation(api.hospital.pharmacy.dispense, { token: w.pharmacist.token, id: rxId, quantities: [5] }); // already below: no new alert
		expect(await stockAlerts()).toHaveLength(2);
	});
});

describe('restock and adjust', () => {
	test('restock adds stock and updates the batch', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		await expect(t.mutation(api.hospital.pharmacy.restock, { token: w.pharmacist.token, id: w.drug, quantity: 0 })).rejects.toThrow(/how many units/);
		await t.mutation(api.hospital.pharmacy.restock, { token: w.pharmacist.token, id: w.drug, quantity: 50, batchNo: 'B-2027', expiryDate: isoIn(700), costPrice: 95, supplier: 'Emzor' });
		const drug = await getDoc(t, w.drug);
		expect(drug).toMatchObject({ quantity: 150, batchNo: 'B-2027', expiryDate: isoIn(700), costPrice: 95 });
		expect(drug.lastRestockAt).toBeTypeOf('number');
		expect((await movements(t, w.drug)).map((m) => [m.type, m.quantity, m.balance, m.note])).toEqual([['restock', 50, 150, 'From Emzor']]);
	});

	test('write-offs and transfers always reduce stock', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		await t.mutation(api.hospital.pharmacy.adjust, { token: w.pharmacist.token, id: w.drug, quantity: 10, type: 'expired', note: 'Expired batch' });
		await t.mutation(api.hospital.pharmacy.adjust, { token: w.pharmacist.token, id: w.drug, quantity: -5, type: 'transfer', note: 'Ward top-up', department: 'Male Medical Ward' });
		expect((await getDoc(t, w.drug)).quantity).toBe(85);
		expect((await movements(t, w.drug)).map((m) => [m.type, m.quantity, m.balance])).toEqual([
			['expired', -10, 90],
			['transfer', -5, 85]
		]);
	});

	test('a count adjustment can go either way but never below zero', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		await t.mutation(api.hospital.pharmacy.adjust, { token: w.pharmacist.token, id: w.drug, quantity: 4, type: 'adjustment', note: 'Stock count' });
		await t.mutation(api.hospital.pharmacy.adjust, { token: w.pharmacist.token, id: w.drug, quantity: -14, type: 'adjustment', note: 'Stock count' });
		expect((await getDoc(t, w.drug)).quantity).toBe(90);
		await expect(t.mutation(api.hospital.pharmacy.adjust, { token: w.pharmacist.token, id: w.drug, quantity: -91, type: 'adjustment', note: 'Stock count' })).rejects.toThrow(
			/Only 90 capsules/
		);
		expect((await getDoc(t, w.drug)).quantity).toBe(90);
	});

	test('needs a reason, a department for transfers, and pharmacy staff', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		await expect(t.mutation(api.hospital.pharmacy.adjust, { token: w.pharmacist.token, id: w.drug, quantity: 1, type: 'expired', note: ' ' })).rejects.toThrow(/Give a reason/);
		await expect(t.mutation(api.hospital.pharmacy.adjust, { token: w.pharmacist.token, id: w.drug, quantity: 1, type: 'transfer', note: 'Top-up' })).rejects.toThrow(/Choose the department/);
		await expect(t.mutation(api.hospital.pharmacy.restock, { token: w.nurse.token, id: w.drug, quantity: 5 })).rejects.toThrow(/role does not allow/);
		await expect(t.mutation(api.hospital.pharmacy.adjust, { token: w.doctor.token, id: w.drug, quantity: 1, type: 'expired', note: 'x' })).rejects.toThrow(/role does not allow/);
	});

	test('a new item can start with opening stock', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const id = await t.mutation(api.hospital.pharmacy.saveDrug, {
			token: w.pharmacist.token,
			name: 'Paracetamol 500mg',
			category: 'Analgesics',
			kind: 'medication',
			form: 'Tablet',
			unit: 'Tablets',
			unitPrice: 20,
			costPrice: 10,
			reorderLevel: 100,
			location: 'Main pharmacy',
			nhisCovered: true,
			openingStock: 500
		});
		expect((await getDoc(t, id)).quantity).toBe(500);
		expect((await movements(t, id)).map((m) => [m.type, m.quantity, m.note])).toEqual([['restock', 500, 'Opening stock']]);
	});
});
