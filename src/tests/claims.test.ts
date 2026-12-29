import { describe, expect, test } from 'vitest';
import { api, internal } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import { addToBill } from '../convex/lib/hospitalServer';
import { getDoc, makeWorld, newBackend, visit, type T, type World } from './world';

/** An insured visit bill: consultation (fully covered) + drugs (10% co-pay) + dressing (not covered). */
async function insuredBill(t: T, w: World, status: 'in_consultation' | 'completed' = 'completed') {
	const visitId = await visit(t, w, w.insured, { status, payer: 'nhis', enrolmentId: w.enrolment });
	await t.run((ctx) => ctx.db.patch(visitId, { diagnoses: ['Malaria (B54)'] }));
	const billId = (await t.mutation((ctx) =>
		addToBill(ctx, { patientId: w.insured, visitId, payer: 'nhis', enrolmentId: w.enrolment }, [
			{ description: 'General consultation', category: 'consultation', quantity: 1, unitPrice: 5000 },
			{ description: 'Amoxicillin 500mg × 6', category: 'drugs', quantity: 6, unitPrice: 150 },
			{ description: 'Wound dressing', category: 'procedure', quantity: 1, unitPrice: 2500 }
		])
	))!;
	return { visitId, billId };
}

async function draftClaim() {
	const t = newBackend();
	const w = await makeWorld(t);
	const { billId } = await insuredBill(t, w);
	const id = await t.mutation(api.hospital.nhis.createClaim, { token: w.nhis.token, billId });
	const move = (to: string, extra: { note?: string; approvedAmount?: number; paidAmount?: number; ids?: Id<'claims'>[] } = {}) =>
		t.mutation(api.hospital.nhis.moveClaim, { token: w.nhis.token, ids: extra.ids ?? [id], to, ...extra });
	return { t, w, billId, id, move };
}

describe('createClaim', () => {
	test('claims only the covered part of the bill', async () => {
		const { t, billId, id } = await draftClaim();
		const claim = await getDoc(t, id);
		const bill = await getDoc(t, billId);
		expect(bill.coveredTotal).toBe(5810);
		expect(claim).toMatchObject({ status: 'draft', amount: 5810, paidAmount: 0, billId, diagnosis: 'Malaria (B54)' });
		expect(claim.claimNo).toMatch(/^CLM-\d{4}-000001$/);
		expect(claim.lines.map((l) => [l.description, l.quantity, l.unitPrice, l.amount])).toEqual([
			['General consultation', 1, 5000, 5000],
			['Amoxicillin 500mg × 6', 6, 135, 810]
		]);
		expect(bill.claimId).toBe(id);
		expect(claim.history).toHaveLength(1);
	});

	test('a visit must be finished before it is claimed', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const { visitId, billId } = await insuredBill(t, w, 'in_consultation');
		await expect(t.mutation(api.hospital.nhis.createClaim, { token: w.nhis.token, billId })).rejects.toThrow(/Complete the visit/);
		const unclaimed = await t.query(api.hospital.nhis.unclaimed, { token: w.nhis.token });
		expect(unclaimed.map((b) => [b._id, b.stillInVisit])).toEqual([[billId, true]]);

		await t.run((ctx) => ctx.db.patch(visitId, { status: 'completed' }));
		await t.mutation(api.hospital.nhis.createClaim, { token: w.nhis.token, billId });
		expect(await t.query(api.hospital.nhis.unclaimed, { token: w.nhis.token })).toEqual([]);
	});

	test('an admission must be discharged before it is claimed', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const admissionId = await t.run(async (ctx) => {
			const wardId = await ctx.db.insert('wards', { name: 'Female Medical Ward', type: 'General (Female)', floor: 'Ground', dailyRate: 8000, active: true });
			const bedId = await ctx.db.insert('beds', { wardId, label: 'FM-01', status: 'occupied' });
			return ctx.db.insert('admissions', {
				admissionNo: 'ADM-TEST-1',
				patientId: w.insured,
				wardId,
				bedId,
				doctorName: 'Dr. Doctor',
				reason: 'Severe malaria',
				payer: 'nhis',
				enrolmentId: w.enrolment,
				status: 'admitted',
				admittedAt: Date.now(),
				bedHistory: [],
				createdBy: w.doctor.userId
			});
		});
		const billId = (await t.mutation((ctx) =>
			addToBill(ctx, { patientId: w.insured, admissionId, payer: 'nhis', enrolmentId: w.enrolment }, [{ description: 'Bed (1 day)', category: 'inpatient', quantity: 1, unitPrice: 8000 }])
		))!;
		await expect(t.mutation(api.hospital.nhis.createClaim, { token: w.nhis.token, billId })).rejects.toThrow(/Discharge the patient/);
		await t.run((ctx) => ctx.db.patch(admissionId, { status: 'discharged', dischargedAt: Date.now() }));
		const id = await t.mutation(api.hospital.nhis.createClaim, { token: w.nhis.token, billId });
		expect((await getDoc(t, id)).amount).toBe(8000);
	});

	test('refuses self-pay bills, duplicates, void bills and non-NHIS staff', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const selfPay = (await t.mutation(api.hospital.billing.addCharges, { token: w.records.token, patientId: w.selfPay, services: [{ serviceId: w.consult, quantity: 1 }] }))!;
		await expect(t.mutation(api.hospital.nhis.createClaim, { token: w.nhis.token, billId: selfPay })).rejects.toThrow(/Nothing on this bill is covered/);

		const { billId } = await insuredBill(t, w);
		await expect(t.mutation(api.hospital.nhis.createClaim, { token: w.records.token, billId })).rejects.toThrow(/role does not allow/);
		await t.mutation(api.hospital.nhis.createClaim, { token: w.nhis.token, billId });
		await expect(t.mutation(api.hospital.nhis.createClaim, { token: w.nhis.token, billId })).rejects.toThrow(/already exists/);

		await t.run((ctx) => ctx.db.patch(selfPay, { status: 'void' }));
		await expect(t.mutation(api.hospital.nhis.createClaim, { token: w.nhis.token, billId: selfPay })).rejects.toThrow(/Bill not found/);
	});
});

describe('moveClaim', () => {
	test('draft → submitted → vetted → approved (cut) → paid', async () => {
		const { t, id, move } = await draftClaim();
		await move('submitted');
		expect((await getDoc(t, id)).submittedAt).toBeTypeOf('number');
		await move('vetted');
		await move('approved', { approvedAmount: 5500 });
		await move('paid');
		const claim = await getDoc(t, id);
		expect(claim).toMatchObject({ status: 'paid', amount: 5810, approvedAmount: 5500, paidAmount: 5500 });
		expect(claim.paidAt).toBeTypeOf('number');
		expect(claim.history.map((h) => h.status)).toEqual(['draft', 'submitted', 'vetted', 'approved', 'paid']);
	});

	test('approval defaults to the claimed amount', async () => {
		const { t, id, move } = await draftClaim();
		await move('submitted');
		await expect(move('approved')).rejects.toThrow(/cannot move from submitted to approved/);
		await move('vetted');
		await move('approved');
		expect((await getDoc(t, id)).approvedAmount).toBe(5810);
	});

	test('part payments add up, and the last one marks the claim paid', async () => {
		const { t, id, move } = await draftClaim();
		for (const s of ['submitted', 'vetted']) await move(s);
		await move('approved', { approvedAmount: 5000 });
		await expect(move('part_paid')).rejects.toThrow(/amount the HMO paid/);
		await move('part_paid', { paidAmount: 2000 });
		expect(await getDoc(t, id)).toMatchObject({ status: 'part_paid', paidAmount: 2000 });
		await move('paid');
		expect(await getDoc(t, id)).toMatchObject({ status: 'paid', paidAmount: 5000 });

		const second = await draftClaim();
		for (const s of ['submitted', 'vetted', 'approved']) await second.move(s);
		await second.move('part_paid', { paidAmount: 5810 });
		expect((await getDoc(second.t, second.id)).status).toBe('paid');
	});

	test('illegal moves are refused', async () => {
		const { id, move } = await draftClaim();
		await expect(move('approved')).rejects.toThrow(/cannot move from draft to approved/);
		await expect(move('paid')).rejects.toThrow(/cannot move from draft to paid/);
		await expect(move('nonsense')).rejects.toThrow(/cannot move/);
		for (const s of ['submitted', 'vetted', 'approved', 'paid']) await move(s);
		await expect(move('draft')).rejects.toThrow(/cannot move from paid/);
		expect(id).toBeTruthy();
	});

	test('queries and rejections need the HMO reason; a rejected claim can be redrafted', async () => {
		const { t, id, move } = await draftClaim();
		await move('submitted');
		await expect(move('queried')).rejects.toThrow(/HMO’s reason/);
		await move('queried', { note: 'Attach the PA code' });
		await move('submitted');
		await expect(move('rejected', { note: '  ' })).rejects.toThrow(/HMO’s reason/);
		await move('rejected', { note: 'Not covered' });
		await move('draft');
		const claim = await getDoc(t, id);
		expect(claim.status).toBe('draft');
		expect(claim.submittedAt).toBeUndefined();
		expect(claim.history.at(-2)).toMatchObject({ status: 'rejected', note: 'Not covered' });
	});

	test('a batch move is all or nothing', async () => {
		const { t, w, id, move } = await draftClaim();
		const { billId } = await insuredBill(t, w);
		const other = await t.mutation(api.hospital.nhis.createClaim, { token: w.nhis.token, billId });
		await move('submitted', { ids: [other] });
		// `id` can go draft → submitted, `other` cannot (already submitted): nothing moves.
		await expect(move('submitted', { ids: [id, other] })).rejects.toThrow(/cannot move from submitted/);
		expect((await getDoc(t, id)).status).toBe('draft');
		await move('vetted', { ids: [other] });
		await move('submitted', { ids: [id] });
		await move('vetted', { ids: [id] });
		await move('approved', { ids: [id, other] });
		expect([(await getDoc(t, id)).status, (await getDoc(t, other)).status]).toEqual(['approved', 'approved']);
	});

	test('only NHIS staff move claims', async () => {
		const { t, w, id } = await draftClaim();
		await expect(t.mutation(api.hospital.nhis.moveClaim, { token: w.doctor.token, ids: [id], to: 'submitted' })).rejects.toThrow(/role does not allow/);
	});
});

describe('dashboard totals', () => {
	const statsOf = (t: T) =>
		t.run(async (ctx) => Object.fromEntries((await ctx.db.query('claimStats').collect()).filter((r) => r.count).map((r) => [r.status, [r.count, r.amount]])));

	test('claim totals follow every create and move', async () => {
		const { t, w, move } = await draftClaim();
		expect(await statsOf(t)).toEqual({ draft: [1, 5810] });
		await move('submitted');
		await move('vetted');
		await move('approved', { approvedAmount: 5000 });
		const { billId } = await insuredBill(t, w);
		await t.mutation(api.hospital.nhis.createClaim, { token: w.nhis.token, billId });
		expect(await statsOf(t)).toEqual({ approved: [1, 5810], draft: [1, 5810] });

		const d = await t.query(api.hospital.nhis.dashboard, { token: w.nhis.token });
		expect(d.byStatus.filter((s) => s.count).map((s) => [s.status, s.count])).toEqual([
			['draft', 1],
			['approved', 1]
		]);
		expect(d).toMatchObject({ receivable: 5000, paidThisMonth: 0, active: 1, unclaimed: 0, insurers: 1 });
		expect(d.aging[0].value).toBe(5000);

		await move('paid');
		const after = await t.query(api.hospital.nhis.dashboard, { token: w.nhis.token });
		expect(after).toMatchObject({ receivable: 0, paidThisMonth: 5000 });
	});

	test('totals rebuild from the claims, and the dashboard copes before they exist', async () => {
		const { t, w, move } = await draftClaim();
		await move('submitted');
		await t.run(async (ctx) => {
			for (const r of await ctx.db.query('claimStats').collect()) await ctx.db.delete(r._id);
		});
		// No stored totals: the dashboard counts the claims instead.
		const d = await t.query(api.hospital.nhis.dashboard, { token: w.nhis.token });
		expect(d.byStatus.find((s) => s.status === 'submitted')).toMatchObject({ count: 1, amount: 5810 });
		// The next claim write rebuilds them rather than starting from zero.
		await move('vetted');
		expect(await statsOf(t)).toEqual({ vetted: [1, 5810] });
		await t.mutation(internal.hospital.nhis.rebuildClaimStats, {});
		expect(await statsOf(t)).toEqual({ vetted: [1, 5810] });
	});

	test('unclaimed insured bills come from the index, newest first, whatever their age', async () => {
		const t = newBackend();
		const w = await makeWorld(t);
		const first = await insuredBill(t, w);
		// Plenty of self-pay bills in between used to push old insured bills out of view.
		await t.run(async (ctx) => {
			for (let i = 0; i < 600; i++)
				await ctx.db.insert('hospitalBills', {
					billNo: `HB-X-${i}`,
					patientId: w.selfPay,
					payer: 'self',
					lines: [],
					subtotal: 0,
					coveredTotal: 0,
					patientTotal: 0,
					amountPaid: 0,
					status: 'paid',
					payments: []
				});
		});
		const second = await insuredBill(t, w);
		const rows = await t.query(api.hospital.nhis.unclaimed, { token: w.nhis.token });
		expect(rows.map((b) => b._id)).toEqual([second.billId, first.billId]);
		const d = await t.query(api.hospital.nhis.dashboard, { token: w.nhis.token });
		expect(d).toMatchObject({ unclaimed: 2, unclaimedValue: 11620 });
	});

	test('eligibility counts this year’s claims for the enrolee', async () => {
		const { t, w, move } = await draftClaim();
		await move('submitted');
		const v = await t.query(api.hospital.nhis.verify, { token: w.nhis.token, enroleeNo: 'nhia-test-0001' });
		expect(v).toMatchObject({ found: true, usedThisYear: 5810 });
	});
});
