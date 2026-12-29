/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import schema from '../convex/schema';
import type { Doc, Id } from '../convex/_generated/dataModel';

/** Every Convex function module, for convex-test. Tests live outside the functions folder. */
export const modules = import.meta.glob(['../convex/**/*.ts', '../convex/_generated/*.js', '!../convex/**/*.d.ts']);

const DAY = 86_400_000;
export const isoIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

export type T = ReturnType<typeof newBackend>;
export const newBackend = () => convexTest(schema, modules);

type Role = Doc<'users'>['role'];

/** A signed-in staff member: inserts the user and a live session, returns the token. */
export async function staff(t: T, role: Role, name: string = role) {
	return t.run(async (ctx) => {
		const userId = await ctx.db.insert('users', {
			email: `${role}-${Math.random().toString(36).slice(2)}@test.local`,
			name,
			role,
			passwordHash: 'not-used',
			salt: 'not-used',
			status: 'active',
			mustChangePassword: false,
			// A live session means two-step sign-in is already set up where the role needs it.
			totpEnabled: true
		});
		const token = `tok-${role}-${Math.random().toString(36).slice(2)}`;
		await ctx.db.insert('sessions', { userId, token, expiresAt: Date.now() + DAY });
		return { userId, token };
	});
}

export type World = Awaited<ReturnType<typeof makeWorld>>;

/**
 * A small hospital: staff for each desk, one patient on an NHIS plan
 * (drugs 10% co-pay, consultation free, procedures not covered), one
 * self-pay patient, a stocked drug and two tariff services.
 */
export async function makeWorld(t: T) {
	const admin = await staff(t, 'hospital_admin', 'Dr. Admin');
	const records = await staff(t, 'records_officer', 'Records Officer');
	const nhis = await staff(t, 'nhis_officer', 'NHIS Officer');
	const pharmacist = await staff(t, 'pharmacist', 'Pharmacist');
	const doctor = await staff(t, 'doctor', 'Dr. Doctor');
	const nurse = await staff(t, 'nurse', 'Nurse');
	const labScientist = await staff(t, 'lab_scientist', 'Lab Scientist');

	const data = await t.run(async (ctx) => {
		const patient = (first: string, last: string) =>
			ctx.db.insert('patients', {
				patientNo: `GBP-TEST-${first}`,
				firstName: first,
				lastName: last,
				gender: 'Female',
				dob: '1990-01-01',
				phone: '+2348000000000',
				source: 'hospital',
				consentToMessaging: false,
				searchText: `${first} ${last}`.toLowerCase()
			});
		const insured = await patient('Amaka', 'Obi');
		const selfPay = await patient('Simon', 'Rotimi');

		const hmoId = await ctx.db.insert('hmos', { code: 'NHIA', name: 'NHIA', type: 'NHIA', paymentTermsDays: 30, active: true });
		const planId = await ctx.db.insert('insurancePlans', {
			hmoId,
			name: 'Formal Sector',
			scheme: 'FSSHIP',
			capitationRate: 750,
			drugCopayPercent: 10,
			consultationCopayPercent: 0,
			coverage: { consultation: true, drugs: true, labs: true, imaging: true, inpatient: true, procedure: false, maternity: true },
			paRequiredAbove: 50_000,
			active: true
		});
		const enrolment = await ctx.db.insert('enrolments', {
			enroleeNo: 'NHIA-TEST-0001',
			patientId: insured,
			hmoId,
			planId,
			membership: 'principal',
			primaryFacility: 'GBridge General Hospital',
			validFrom: isoIn(-30),
			validTo: isoIn(335),
			status: 'active',
			createdBy: admin.userId
		});

		const drug = await ctx.db.insert('drugs', {
			code: '#D000001',
			name: 'Amoxicillin 500mg',
			category: 'Antibiotics',
			kind: 'medication',
			form: 'Capsule',
			unit: 'Capsules',
			unitPrice: 150,
			costPrice: 90,
			quantity: 100,
			reorderLevel: 20,
			location: 'Main pharmacy',
			expiryDate: isoIn(365),
			nhisCovered: true,
			active: true
		});
		const consult = await ctx.db.insert('hospitalServices', { code: 'CONS-GP', name: 'General consultation', category: 'Consultation', billCategory: 'consultation', price: 5000, nhisCovered: true, active: true });
		const dressing = await ctx.db.insert('hospitalServices', { code: 'PROC-DRS', name: 'Wound dressing', category: 'Procedure', billCategory: 'procedure', price: 2500, nhisCovered: false, active: true });
		return { insured, selfPay, hmoId, planId, enrolment, drug, consult, dressing };
	});

	return { admin, records, nhis, pharmacist, doctor, nurse, labScientist, ...data };
}

/** Insert an out-patient visit directly, in the given status. */
export async function visit(
	t: T,
	w: World,
	patientId: Id<'patients'>,
	opts: { status?: Doc<'visits'>['status']; payer?: Doc<'visits'>['payer']; enrolmentId?: Id<'enrolments'> } = {}
) {
	return t.run((ctx) =>
		ctx.db.insert('visits', {
			visitNo: `OPD-TEST-${Math.random().toString(36).slice(2, 8)}`,
			queueNo: 1,
			patientId,
			type: 'new',
			department: 'General Outpatient (GOPD)',
			payer: opts.payer ?? 'self',
			enrolmentId: opts.enrolmentId,
			status: opts.status ?? 'in_consultation',
			createdBy: w.records.userId,
			createdByName: 'Records Officer'
		})
	);
}

export const getDoc = <TName extends 'hospitalBills' | 'claims' | 'drugs' | 'prescriptions' | 'orders' | 'tests' | 'labAppointments'>(t: T, id: Id<TName>) =>
	t.run((ctx) => ctx.db.get(id)) as Promise<Doc<TName>>;
