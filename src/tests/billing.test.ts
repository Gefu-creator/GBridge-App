import { describe, expect, test } from 'vitest';
import { api } from '../convex/_generated/api';
import { addToBill, splitCover, totals } from '../convex/lib/hospitalServer';
import type { Doc } from '../convex/_generated/dataModel';
import { getDoc, makeWorld, newBackend, visit } from './world';

const plan = {
	drugCopayPercent: 10,
	consultationCopayPercent: 20,
	coverage: { consultation: true, drugs: true, labs: true, imaging: false, inpatient: true, procedure: false, maternity: true }
} as unknown as Doc<'insurancePlans'>;

describe('splitCover', () => {
	test('self-pay and corporate patients pay everything', () => {
		expect(splitCover(plan, 'self', 'drugs', 1000)).toEqual({ covered: 0, patient: 1000 });
		expect(splitCover(plan, 'corporate', 'consultation', 1000)).toEqual({ covered: 0, patient: 1000 });
	});

	test('drug and consultation co-pays come from the plan', () => {
		expect(splitCover(plan, 'nhis', 'drugs', 1000)).toEqual({ covered: 900, patient: 100 });
		expect(splitCover(plan, 'hmo', 'consultation', 5000)).toEqual({ covered: 4000, patient: 1000 });
	});

	test('other covered categories have no co-pay', () => {
		expect(splitCover(plan, 'nhis', 'labs', 7300)).toEqual({ covered: 7300, patient: 0 });
	});

	test('categories the plan excludes, and "other", fall to the patient', () => {
		expect(splitCover(plan, 'nhis', 'procedure', 2500)).toEqual({ covered: 0, patient: 2500 });
		expect(splitCover(plan, 'nhis', 'imaging', 8000)).toEqual({ covered: 0, patient: 8000 });
		expect(splitCover(plan, 'nhis', 'other', 10000)).toEqual({ covered: 0, patient: 10000 });
	});

	test('no plan means no cover', () => {
		expect(splitCover(null, 'nhis', 'drugs', 500)).toEqual({ covered: 0, patient: 500 });
	});

	test('rounds to kobo', () => {
		expect(splitCover(plan, 'nhis', 'drugs', 333.33)).toEqual({ covered: 300, patient: 33.33 });
	});
});

describe('totals', () => {
	const line = (amount: number, covered: number) =>
		({ description: 'x', category: 'drugs', quantity: 1, unitPrice: amount, amount, covered, patient: amount - covered, at: 0 }) as Doc<'hospitalBills'>['lines'][number];

	test('status follows what the patient has paid', () => {
		const lines = [line(1000, 900), line(2500, 0)];
		expect(totals(lines, 0)).toEqual({ subtotal: 3500, coveredTotal: 900, patientTotal: 2600, status: 'open' });
		expect(totals(lines, 1000).status).toBe('part_paid');
		expect(totals(lines, 2600).status).toBe('paid');
	});

	test('a fully covered bill is already paid', () => {
		expect(totals([line(5000, 5000)], 0).status).toBe('paid');
	});
});

describe('addCharges', () => {
	test('splits each line by the enrolee plan', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const id = await t.mutation(api.hospital.billing.addCharges, {
			token: w.records.token,
			patientId: w.insured,
			payer: 'nhis',
			enrolmentId: w.enrolment,
			services: [
				{ serviceId: w.consult, quantity: 1 },
				{ serviceId: w.dressing, quantity: 2 }
			]
		});
		const bill = await getDoc(t, id!);
		expect(bill).toMatchObject({ subtotal: 10000, coveredTotal: 5000, patientTotal: 5000, status: 'open', payer: 'nhis' });
		expect(bill.billNo).toMatch(/^HB-\d{4}-000001$/);
		expect(bill.lines.map((l) => [l.description, l.covered, l.patient])).toEqual([
			['General consultation', 5000, 0],
			['Wound dressing', 0, 5000]
		]);
	});

	test('a self-pay bill ignores any enrolment passed in', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const id = await t.mutation(api.hospital.billing.addCharges, {
			token: w.records.token,
			patientId: w.insured,
			payer: 'self',
			enrolmentId: w.enrolment,
			services: [{ serviceId: w.consult, quantity: 1 }]
		});
		const bill = await getDoc(t, id!);
		expect(bill.enrolmentId).toBeUndefined();
		expect(bill).toMatchObject({ coveredTotal: 0, patientTotal: 5000 });
	});

	test('validates custom charges and inactive services', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		await expect(
			t.mutation(api.hospital.billing.addCharges, { token: w.records.token, patientId: w.selfPay, custom: { description: ' ', category: 'other', quantity: 1, unitPrice: 100 } })
		).rejects.toThrow(/Describe the charge/);
		await expect(t.mutation(api.hospital.billing.addCharges, { token: w.records.token, patientId: w.selfPay })).rejects.toThrow(/at least one charge/);
		await t.run((ctx) => ctx.db.patch(w.dressing, { active: false }));
		await expect(
			t.mutation(api.hospital.billing.addCharges, { token: w.records.token, patientId: w.selfPay, services: [{ serviceId: w.dressing, quantity: 1 }] })
		).rejects.toThrow(/no longer offered/);
	});

	test('charges for one visit build up on one running bill', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const visitId = await visit(t, w, w.selfPay);
		const info = { patientId: w.selfPay, visitId, payer: 'self' as const };
		const first = await t.mutation((ctx) => addToBill(ctx, info, [{ description: 'Consultation', category: 'consultation', quantity: 1, unitPrice: 5000 }]));
		const second = await t.mutation((ctx) => addToBill(ctx, info, [{ description: 'Amoxicillin × 6', category: 'drugs', quantity: 6, unitPrice: 250 }]));
		expect(second).toEqual(first);
		const bill = await getDoc(t, first!);
		expect(bill.lines).toHaveLength(2);
		expect(bill).toMatchObject({ subtotal: 6500, patientTotal: 6500 });
	});

	test('staff outside billing and clinical roles cannot add charges', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const args = { patientId: w.selfPay, services: [{ serviceId: w.consult, quantity: 1 }] };
		await expect(t.mutation(api.hospital.billing.addCharges, { token: w.pharmacist.token, ...args })).rejects.toThrow(/role does not allow/);
		await expect(t.mutation(api.hospital.billing.addCharges, { token: w.labScientist.token, ...args })).rejects.toThrow(/only available to GBridge General Hospital staff/);
		await expect(t.mutation(api.hospital.billing.addCharges, { token: 'no-such-token', ...args })).rejects.toThrow(/session has expired/);
		await expect(t.mutation(api.hospital.billing.addCharges, { token: w.nurse.token, ...args })).resolves.toBeTruthy();
	});
});

describe('pay', () => {
	async function selfPayBill() {
		const t = newBackend();
		const w = await makeWorld(t);
		const id = (await t.mutation(api.hospital.billing.addCharges, {
			token: w.records.token,
			patientId: w.selfPay,
			services: [{ serviceId: w.consult, quantity: 1 }]
		}))!;
		return { t, w, id };
	}

	test('part payment, then settlement', async () => {
		const { t, w, id } = await selfPayBill();
		await t.mutation(api.hospital.billing.pay, { token: w.records.token, id, amount: 2000, method: 'cash' });
		expect(await getDoc(t, id)).toMatchObject({ amountPaid: 2000, status: 'part_paid' });
		const ref = await t.mutation(api.hospital.billing.pay, { token: w.records.token, id, amount: 3000, method: 'pos', reference: 'POS-123' });
		expect(ref).toBe('POS-123');
		const bill = await getDoc(t, id);
		expect(bill).toMatchObject({ amountPaid: 5000, status: 'paid' });
		expect(bill.payments.map((p) => [p.amount, p.method, p.byName])).toEqual([
			[2000, 'cash', 'Records Officer'],
			[3000, 'pos', 'Records Officer']
		]);
		expect(bill.payments[0].reference).toMatch(/^HRC-/);
	});

	test('refuses zero, negative and overpayments', async () => {
		const { t, w, id } = await selfPayBill();
		await expect(t.mutation(api.hospital.billing.pay, { token: w.records.token, id, amount: 0, method: 'cash' })).rejects.toThrow(/amount received/);
		await expect(t.mutation(api.hospital.billing.pay, { token: w.records.token, id, amount: -5, method: 'cash' })).rejects.toThrow(/amount received/);
		await expect(t.mutation(api.hospital.billing.pay, { token: w.records.token, id, amount: 5000.5, method: 'cash' })).rejects.toThrow(/only owes/);
		await t.mutation(api.hospital.billing.pay, { token: w.records.token, id, amount: 5000, method: 'cash' });
		await expect(t.mutation(api.hospital.billing.pay, { token: w.records.token, id, amount: 1, method: 'cash' })).rejects.toThrow(/only owes/);
	});

	test('only billing staff take payments', async () => {
		const { t, w, id } = await selfPayBill();
		await expect(t.mutation(api.hospital.billing.pay, { token: w.doctor.token, id, amount: 100, method: 'cash' })).rejects.toThrow(/role does not allow/);
	});
});

describe('voidBill and removeLine', () => {
	test('a paid bill cannot be voided; an unpaid one can, with a reason', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const add = () => t.mutation(api.hospital.billing.addCharges, { token: w.records.token, patientId: w.selfPay, services: [{ serviceId: w.consult, quantity: 1 }] });
		const paid = (await add())!;
		await t.mutation(api.hospital.billing.pay, { token: w.records.token, id: paid, amount: 100, method: 'cash' });
		await expect(t.mutation(api.hospital.billing.voidBill, { token: w.admin.token, id: paid, reason: 'Duplicate' })).rejects.toThrow(/Refund the payments/);

		const open = (await add())!;
		await expect(t.mutation(api.hospital.billing.voidBill, { token: w.records.token, id: open, reason: 'Duplicate' })).rejects.toThrow(/role does not allow/);
		await expect(t.mutation(api.hospital.billing.voidBill, { token: w.admin.token, id: open, reason: ' ' })).rejects.toThrow(/Give a reason/);
		await t.mutation(api.hospital.billing.voidBill, { token: w.admin.token, id: open, reason: 'Duplicate' });
		expect((await getDoc(t, open)).status).toBe('void');
		await expect(t.mutation(api.hospital.billing.pay, { token: w.records.token, id: open, amount: 100, method: 'cash' })).rejects.toThrow(/Bill not found/);
		await expect(t.mutation(api.hospital.billing.addCharges, { token: w.records.token, billId: open, services: [{ serviceId: w.consult, quantity: 1 }] })).rejects.toThrow(
			/Bill not found/
		);
	});

	test('removing a line recalculates the totals', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const id = (await t.mutation(api.hospital.billing.addCharges, {
			token: w.records.token,
			patientId: w.insured,
			payer: 'nhis',
			enrolmentId: w.enrolment,
			services: [
				{ serviceId: w.consult, quantity: 1 },
				{ serviceId: w.dressing, quantity: 1 }
			]
		}))!;
		await expect(t.mutation(api.hospital.billing.removeLine, { token: w.admin.token, id, index: 1, reason: '' })).rejects.toThrow(/Give a reason/);
		await t.mutation(api.hospital.billing.removeLine, { token: w.admin.token, id, index: 1, reason: 'Not done' });
		expect(await getDoc(t, id)).toMatchObject({ subtotal: 5000, coveredTotal: 5000, patientTotal: 0, status: 'paid' });
		await expect(t.mutation(api.hospital.billing.removeLine, { token: w.admin.token, id, index: 5, reason: 'x' })).rejects.toThrow(/Charge not found/);
	});
});

describe('claimed bills are frozen', () => {
	async function claimedVisitBill() {
		const t = newBackend();
		const w = await makeWorld(t);
		const visitId = await visit(t, w, w.insured, { status: 'completed', payer: 'nhis', enrolmentId: w.enrolment });
		const billId = (await t.mutation((ctx) =>
			addToBill(ctx, { patientId: w.insured, visitId, payer: 'nhis', enrolmentId: w.enrolment }, [{ description: 'Consultation', category: 'consultation', quantity: 1, unitPrice: 5000 }])
		))!;
		await t.mutation(api.hospital.nhis.createClaim, { token: w.nhis.token, billId });
		return { t, w, visitId, billId };
	}

	test('charges cannot be added, removed or voided on a claimed bill', async () => {
		const { t, w, billId } = await claimedVisitBill();
		await expect(t.mutation(api.hospital.billing.addCharges, { token: w.records.token, billId, services: [{ serviceId: w.consult, quantity: 1 }] })).rejects.toThrow(
			/already been claimed/
		);
		await expect(t.mutation((ctx) => addToBill(ctx, { patientId: w.insured, payer: 'nhis' }, [{ description: 'x', category: 'drugs', quantity: 1, unitPrice: 1 }], billId))).rejects.toThrow(
			/already been claimed/
		);
		await expect(t.mutation(api.hospital.billing.removeLine, { token: w.admin.token, id: billId, index: 0, reason: 'x' })).rejects.toThrow(/has been claimed/);
		await expect(t.mutation(api.hospital.billing.voidBill, { token: w.admin.token, id: billId, reason: 'x' })).rejects.toThrow(/claimed from the HMO/);
	});

	test('later charges for the same visit go on a new bill', async () => {
		const { t, w, visitId, billId } = await claimedVisitBill();
		const next = await t.mutation((ctx) =>
			addToBill(ctx, { patientId: w.insured, visitId, payer: 'nhis', enrolmentId: w.enrolment }, [{ description: 'Amoxicillin × 6', category: 'drugs', quantity: 6, unitPrice: 150 }])
		);
		expect(next).not.toEqual(billId);
		expect(await getDoc(t, next!)).toMatchObject({ subtotal: 900, coveredTotal: 810, patientTotal: 90 });
		expect((await getDoc(t, billId)).lines).toHaveLength(1);
	});
});

describe('refunds', () => {
	async function paidBill() {
		const t = newBackend();
		const w = await makeWorld(t);
		const id = (await t.mutation(api.hospital.billing.addCharges, {
			token: w.records.token,
			patientId: w.selfPay,
			services: [
				{ serviceId: w.consult, quantity: 1 },
				{ serviceId: w.dressing, quantity: 1 }
			]
		}))!;
		await t.mutation(api.hospital.billing.pay, { token: w.records.token, id, amount: 7500, method: 'Cash' });
		const refund = (amount: number, reason = 'Dressing not done', token = w.admin.token) =>
			t.mutation(api.hospital.billing.refund, { token, id, amount, method: 'Cash', reason });
		return { t, w, id, refund };
	}

	test('removing a charge from a paid bill leaves a refund that gets recorded', async () => {
		const { t, w, id, refund } = await paidBill();
		await t.mutation(api.hospital.billing.removeLine, { token: w.admin.token, id, index: 1, reason: 'Not done' });
		expect(await getDoc(t, id)).toMatchObject({ patientTotal: 5000, amountPaid: 7500, status: 'paid' });

		await refund(2500);
		const bill = await getDoc(t, id);
		expect(bill).toMatchObject({ patientTotal: 5000, amountPaid: 5000, status: 'paid' });
		expect(bill.payments.map((p) => p.amount)).toEqual([7500, -2500]);
	});

	test('only an admin can refund, with a reason, and never more than was paid', async () => {
		const { w, refund } = await paidBill();
		await expect(refund(100, 'x', w.records.token)).rejects.toThrow(/role does not allow/);
		await expect(refund(100, ' ')).rejects.toThrow(/Give a reason/);
		await expect(refund(0)).rejects.toThrow(/amount returned/);
		await expect(refund(-50)).rejects.toThrow(/amount returned/);
		await expect(refund(7500.5)).rejects.toThrow(/Only .*7,500 has been paid/);
	});

	test('refunding everything reopens the balance, so the bill can be voided', async () => {
		const { t, w, id, refund } = await paidBill();
		await refund(1000);
		expect(await getDoc(t, id)).toMatchObject({ amountPaid: 6500, status: 'part_paid' });
		await refund(6500);
		expect(await getDoc(t, id)).toMatchObject({ amountPaid: 0, status: 'open' });
		await t.mutation(api.hospital.billing.voidBill, { token: w.admin.token, id, reason: 'Raised in error' });
		expect((await getDoc(t, id)).status).toBe('void');
	});
});
