import { ConvexError, v } from 'convex/values';
import { mutation, query, type MutationCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { CATALOG } from './lib/catalogSeed';
import { createAccount } from './lib/accounts';
import { quote } from './lib/pricing';
import { applyPayment, createOrRefreshInvoice } from './lib/billing';
import { ids, patientSearchText, randomCode, demoMode } from './lib/server';

/**
 * Demo / first-run data. Only runs on an empty deployment.
 *
 * Demo sign-ins (test values for local development only):
 *   Super admin     admin@gbridgelab.com      Admin@12345
 *   Lab manager     manager@gbridgelab.com    Manager@12345
 *   Lab scientist   scientist@gbridgelab.com  Scientist@12345
 *   Pathologist     pathologist@gbridgelab.com Patho@12345
 *   Front desk      frontdesk@gbridgelab.com  Desk@12345
 *   Clinic admin    admin@medirest.ng         Clinic@12345
 *   Clinic admin    admin@lifespring.ng       Clinic@12345
 *   Patient         amaka.obi@example.com     Patient@12345
 */

export const status = query({
	args: {},
	handler: async (ctx) => {
		const anyUser = await ctx.db.query('users').first();
		const anyTest = await ctx.db.query('tests').first();
		return { hasUsers: !!anyUser, hasCatalog: !!anyTest, demoAllowed: demoMode() };
	}
});

async function seedCatalog(ctx: MutationCtx) {
	if (await ctx.db.query('tests').first()) return;
	for (const t of CATALOG) await ctx.db.insert('tests', { ...t, active: true });
}

/** Production first run: create the owner account and the test catalog. */
export const firstRun = mutation({
	args: { name: v.string(), email: v.string(), password: v.string() },
	handler: async (ctx, { name, email, password }) => {
		if (await ctx.db.query('users').first()) throw new ConvexError('This system has already been set up.');
		if (password.length < 8) throw new ConvexError('Use at least 8 characters.');
		await seedCatalog(ctx);
		await createAccount(ctx, { name, email, password, role: 'super_admin', title: 'Managing Director' });
		return true;
	}
});

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);

function sampleValue(p: Doc<'tests'>['parameters'][number], abnormal: boolean): string {
	if (p.kind === 'numeric') {
		if (p.refLow !== undefined && p.refHigh !== undefined) {
			const mid = (p.refLow + p.refHigh) / 2;
			const span = p.refHigh - p.refLow;
			const v = abnormal ? p.refHigh + span * 0.2 : mid + (Math.random() - 0.5) * span * 0.4;
			return String(Math.round(v * 100) / 100);
		}
		return p.refText?.includes('not detected') ? 'Not detected' : '0';
	}
	if (p.kind === 'option') return abnormal && p.options ? p.options[p.options.length - 1] : p.normal || p.options?.[0] || '';
	if (/culture/i.test(p.name)) return 'No significant growth after 48 hours';
	if (/sensitivity/i.test(p.name)) return 'Not applicable';
	if (/S\. (Typhi|Paratyphi)/.test(p.name)) return abnormal ? '1:160' : '1:40';
	return 'Within normal limits';
}

export const demo = mutation({
	args: {},
	handler: async (ctx) => {
		if (!demoMode()) throw new ConvexError('Demo data is turned off on this system.');
		if (await ctx.db.query('users').first()) throw new ConvexError('Demo data can only be loaded into an empty system.');
		await seedCatalog(ctx);
		const tests = await ctx.db.query('tests').collect();
		const T = (code: string) => tests.find((t) => t.code === code)!;

		const admin = await createAccount(ctx, { name: 'Adaeze Okafor', email: 'admin@gbridgelab.com', password: 'Admin@12345', role: 'super_admin', title: 'Managing Director', phone: '+2348030000001' });
		await createAccount(ctx, { name: 'Adaeze Nwosu', email: 'manager@gbridgelab.com', password: 'Manager@12345', role: 'lab_admin', title: 'Laboratory Manager', council: 'MLSCN', licenseNo: 'MLSCN/R/14522', phone: '+2348030000002' });
		const sci = await createAccount(ctx, { name: 'Tunde Bakare', email: 'scientist@gbridgelab.com', password: 'Scientist@12345', role: 'lab_scientist', title: 'Senior Medical Laboratory Scientist', council: 'MLSCN', licenseNo: 'MLSCN/R/20871', phone: '+2348030000003' });
		const path = await createAccount(ctx, { name: 'Dr. Halima Sani', email: 'pathologist@gbridgelab.com', password: 'Patho@12345', role: 'pathologist', title: 'Consultant Chemical Pathologist, FMCPath', council: 'MDCN', licenseNo: 'MDCN/45213', phone: '+2348030000004' });
		await createAccount(ctx, { name: 'Blessing Okon', email: 'frontdesk@gbridgelab.com', password: 'Desk@12345', role: 'receptionist', title: 'Front Desk Officer', phone: '+2348030000005' });
		await createAccount(ctx, { name: 'Ifeanyi Eze', email: 'accounts@gbridgelab.com', password: 'Accounts@12345', role: 'accountant', title: 'Accounts Officer', phone: '+2348030000006' });
		const adminDoc = (await ctx.db.get(admin.userId))!;
		const sciDoc = (await ctx.db.get(sci.userId))!;
		const pathDoc = (await ctx.db.get(path.userId))!;

		// Partner clinics
		const clinicSeeds = [
			{ name: 'Medirest Hospital', facilityType: 'Hospital (General)', tier: 'gold' as const, state: 'Lagos', city: 'Ikeja', email: 'admin@medirest.ng', contact: 'Abdulmutalib Anako', md: 'Dr. Femi Adeyemi', reg: 'HEFAMAA/LAG/2019/0441', rules: [{ scope: 'all' as const, type: 'percent' as const, value: 10 }, { scope: 'category' as const, category: 'Imaging & Radiology', type: 'percent' as const, value: 15 }, { scope: 'test' as const, code: 'FBC', type: 'amount' as const, value: 1500 }, { scope: 'order' as const, type: 'percent' as const, value: 5, minTests: 3, label: 'Bundle bonus (3+ tests)' }] },
			{ name: 'LifeSpring Women & Children Clinic', facilityType: 'Specialist Hospital', tier: 'silver' as const, state: 'FCT - Abuja', city: 'Wuse II', email: 'admin@lifespring.ng', contact: 'Ngozi Umeh', md: 'Dr. Aisha Bello', reg: 'FCTA/HFRA/2021/1188', rules: [{ scope: 'category' as const, category: 'Hormones & Fertility', type: 'percent' as const, value: 12 }, { scope: 'order' as const, type: 'amount' as const, value: 3000, minSubtotal: 30000, label: 'Combined tests above ₦30k' }] },
			{ name: 'Harmony Family Clinic', facilityType: 'Private Clinic', tier: 'standard' as const, state: 'Rivers', city: 'Port Harcourt', email: 'hello@harmonyclinic.ng', contact: 'Esther Briggs', md: 'Dr. Tamuno Ibiso', reg: 'RSMOH/PHF/2018/0907', rules: [{ scope: 'all' as const, type: 'percent' as const, value: 7.5 }] }
		];
		const clinicIds: Id<'clinics'>[] = [];
		for (const [i, c] of clinicSeeds.entries()) {
			const id = await ctx.db.insert('clinics', {
				code: await ids.clinic(ctx),
				name: c.name,
				facilityType: c.facilityType,
				ownership: 'Private',
				registrationBody: 'State Ministry of Health (HEFAMAA / Health Facility Monitoring Agency)',
				registrationNumber: c.reg,
				registrationExpiry: '2027-12-31',
				cacNumber: `RC-${1200000 + i * 4411}`,
				medicalDirector: c.md,
				medicalDirectorLicense: `MDCN/${30000 + i * 1777}`,
				email: c.email,
				phone: `+23480900000${i + 1}`,
				whatsapp: `+23480900000${i + 1}`,
				address: `${14 + i * 9} Hospital Road`,
				city: c.city,
				state: c.state,
				contactPerson: c.contact,
				contactPersonRole: 'Administrator',
				contactPersonPhone: `+23481100000${i + 1}`,
				bedCapacity: 20 + i * 15,
				billingMode: i === 1 ? 'clinic_postpaid' : 'patient_pays',
				tier: c.tier,
				status: 'active',
				source: 'onboarded',
				onboardedBy: admin.userId,
				approvedAt: Date.now() - (60 - i * 10) * 86_400_000
			});
			clinicIds.push(id);
			if (i < 2)
				await createAccount(ctx, { name: c.contact, email: c.email, password: 'Clinic@12345', role: 'clinic_admin', clinicId: id, phone: `+23481100000${i + 1}` });
			for (const r of c.rules) {
				await ctx.db.insert('discountRules', {
					clinicId: id,
					scope: r.scope,
					category: 'category' in r ? r.category : undefined,
					testId: 'code' in r ? T(r.code as string)._id : undefined,
					type: r.type,
					value: r.value,
					minTests: 'minTests' in r ? r.minTests : undefined,
					minSubtotal: 'minSubtotal' in r ? r.minSubtotal : undefined,
					label: 'label' in r ? r.label : undefined,
					active: true,
					createdBy: admin.userId
				});
			}
			const docs = [
				{ fullName: `${c.md}`, role: 'Medical Doctor', council: 'MDCN', licenseNo: `MDCN/${30000 + i * 1777}`, specialty: i === 1 ? 'Obstetrics & Gynaecology' : 'General Practice' },
				{ fullName: ['Dr. Kelechi Obi', 'Dr. Zainab Musa', 'Dr. Ibiso George'][i], role: 'Resident Doctor', council: 'MDCN', licenseNo: `MDCN/${51000 + i * 311}`, specialty: 'Internal Medicine' },
				{ fullName: ['Nurse Funmi Ade', 'Nurse Grace Peters', 'Nurse Joy Amadi'][i], role: 'Registered Nurse', council: 'NMCN', licenseNo: `NMCN/RN/${88000 + i * 97}`, specialty: 'Nursing' }
			];
			for (const d of docs) await ctx.db.insert('practitioners', { ...d, clinicId: id, active: true, phone: '+2348050000000' });
		}

		// Pending application
		await ctx.db.insert('clinics', {
			code: await ids.clinic(ctx), name: 'Crestview Medical Centre', facilityType: 'Private Clinic', ownership: 'Private',
			registrationBody: 'State Ministry of Health (HEFAMAA / Health Facility Monitoring Agency)', registrationNumber: 'OGSMOH/2022/0317',
			medicalDirector: 'Dr. Yemi Ogun', medicalDirectorLicense: 'MDCN/60122', email: 'info@crestview.ng', phone: '+2348077770000',
			whatsapp: '+2348077770000', address: '5 Abeokuta Expressway', city: 'Sango-Ota', state: 'Ogun', contactPerson: 'Kemi Ade',
			contactPersonPhone: '+2348077770001', billingMode: 'patient_pays', tier: 'standard', status: 'pending', source: 'application',
			notes: 'We refer ~40 patients monthly for chemistry and imaging.'
		});

		// Patients
		const people = [
			{ firstName: 'Amaka', lastName: 'Obi', gender: 'Female', dob: '1992-04-11', email: 'amaka.obi@example.com', source: 'partner' as const, clinic: 0, portal: true },
			{ firstName: 'Emmanuel', lastName: 'Amos', otherNames: 'Aisosa', gender: 'Male', dob: '1987-09-02', email: 'emmanuel.amos@example.com', source: 'partner' as const, clinic: 0 },
			{ firstName: 'Blessing', lastName: 'David', otherNames: 'Eleojo', gender: 'Female', dob: '1995-01-23', email: 'blessing.david@example.com', source: 'partner' as const, clinic: 1 },
			{ firstName: 'Buhari', lastName: 'Zakari', gender: 'Male', dob: '1979-12-15', email: 'zakari@example.com', source: 'partner' as const, clinic: 2 },
			{ firstName: 'Samuel', lastName: 'Rotimi', gender: 'Male', dob: '1990-06-30', email: 'samuel.rotimi@example.com', source: 'manual_referral' as const, facility: 'St. Luke Hospital, Ibadan' },
			{ firstName: 'Gloria', lastName: 'Rotimi', gender: 'Female', dob: '1993-03-08', email: 'gloria.rotimi@example.com', source: 'walk_in' as const },
			{ firstName: 'Simon', lastName: 'Rotimi', gender: 'Male', dob: '2001-11-19', source: 'walk_in' as const },
			{ firstName: 'Chiamaka', lastName: 'Eze', gender: 'Female', dob: '1998-07-07', email: 'chiamaka.eze@example.com', source: 'partner' as const, clinic: 1 }
		];
		const patientIds: Id<'patients'>[] = [];
		for (const [i, p] of people.entries()) {
			const doc = {
				firstName: p.firstName, lastName: p.lastName, otherNames: p.otherNames, gender: p.gender, dob: p.dob,
				phone: `+2348123456${String(i).padStart(3, '0')}`, whatsapp: `+2348123456${String(i).padStart(3, '0')}`,
				email: p.email, address: `${i + 3} Allen Avenue, Ikeja`, state: 'Lagos', bloodGroup: ['O+', 'A+', 'B+', 'O-'][i % 4],
				genotype: ['AA', 'AS', 'AA', 'AC'][i % 4], consentToMessaging: true, source: p.source,
				clinicId: p.source === 'partner' ? clinicIds[p.clinic!] : undefined,
				referringFacility: p.source === 'manual_referral' ? p.facility : undefined,
				patientNo: await ids.patient(ctx), createdBy: admin.userId,
				nokName: 'Next of Kin', nokPhone: '+2348000000000', nokRelationship: 'Spouse'
			};
			const id = await ctx.db.insert('patients', { ...doc, searchText: patientSearchText(doc) });
			patientIds.push(id);
			if (p.portal) await createAccount(ctx, { name: `${p.firstName} ${p.lastName}`, email: p.email!, password: 'Patient@12345', role: 'patient', patientId: id });
		}

		// Orders across the whole workflow
		const scenarios: { p: number; codes: string[]; stage: Doc<'orders'>['status']; pay: 'none' | 'full' | 'part'; ago: number; abnormal?: boolean; priority?: 'routine' | 'urgent' | 'stat' }[] = [
			{ p: 0, codes: ['MP', 'FBC', 'WIDAL'], stage: 'delivered', pay: 'full', ago: 9, abnormal: true },
			{ p: 1, codes: ['MP', 'FBC'], stage: 'delivered', pay: 'full', ago: 7 },
			{ p: 2, codes: ['FHP', 'PELV'], stage: 'certified', pay: 'none', ago: 5 },
			{ p: 3, codes: ['MP', 'FBC', 'RVS', 'HBSAG'], stage: 'awaiting_certification', pay: 'full', ago: 3 },
			{ p: 4, codes: ['LIPID', 'EUCR', 'HBA1C'], stage: 'processing', pay: 'full', ago: 2 },
			{ p: 5, codes: ['MP', 'FBC'], stage: 'sample_collected', pay: 'full', ago: 1 },
			{ p: 6, codes: ['URINE', 'PT'], stage: 'confirmed', pay: 'part', ago: 1, priority: 'urgent' },
			{ p: 0, codes: ['TFT', 'CRP'], stage: 'confirmed', pay: 'none', ago: 0 },
			{ p: 7, codes: ['ANC', 'OBS'], stage: 'requested', pay: 'none', ago: 0, priority: 'urgent' },
			{ p: 1, codes: ['LFT', 'HCV'], stage: 'requested', pay: 'none', ago: 0, priority: 'stat' }
		];
		const flow: Doc<'orders'>['status'][] = ['requested', 'confirmed', 'sample_collected', 'processing', 'awaiting_certification', 'certified', 'delivered'];
		for (const s of scenarios) {
			const patient = (await ctx.db.get(patientIds[s.p]))!;
			const clinicId = patient.clinicId;
			const rules = clinicId ? await ctx.db.query('discountRules').withIndex('by_clinic', (q) => q.eq('clinicId', clinicId)).collect() : [];
			const picked = s.codes.map(T);
			const q = quote(picked.map((t) => ({ testId: t._id, code: t.code, name: t.name, category: t.category, price: t.price })), rules.map((r) => ({ ...r, testId: r.testId as string | undefined })));
			const practitioner = clinicId
				? await ctx.db.query('practitioners').withIndex('by_clinic', (qq) => qq.eq('clinicId', clinicId)).first()
				: null;
			const t0 = Date.now() - s.ago * 86_400_000;
			const reach = flow.indexOf(s.stage);
			const timeline = flow.slice(0, reach + 1).map((st, k) => ({ at: t0 + k * 3_600_000, status: st, by: k === 0 ? (clinicId ? 'Partner clinic' : 'Blessing Okon') : k >= 5 ? pathDoc.name : sciDoc.name }));
			const orderId = await ctx.db.insert('orders', {
				orderNo: await ids.order(ctx),
				patientId: patient._id,
				clinicId,
				source: patient.source,
				referringFacility: patient.referringFacility,
				practitioner: practitioner
					? { practitionerId: practitioner._id, fullName: practitioner.fullName, role: practitioner.role, council: practitioner.council, licenseNo: practitioner.licenseNo, specialty: practitioner.specialty }
					: patient.source === 'manual_referral'
						? { fullName: 'Dr. Olumide Bankole', role: 'Medical Doctor', council: 'MDCN', licenseNo: 'MDCN/38810', phone: '+2348021112222' }
						: undefined,
				priority: s.priority ?? 'routine',
				clinicalNotes: 'Fever and body weakness for 4 days. Query malaria / typhoid.',
				provisionalDiagnosis: 'Malaria',
				items: q.items.map((i) => ({ ...i, testId: i.testId as Id<'tests'> })),
				subtotal: q.subtotal,
				itemDiscountTotal: q.itemDiscountTotal,
				orderDiscountType: q.orderDiscountType,
				orderDiscountValue: q.orderDiscountValue,
				orderDiscountAmount: q.orderDiscountAmount,
				total: q.total,
				amountPaid: 0,
				status: s.stage,
				paymentStatus: 'unpaid',
				createdBy: admin.userId,
				createdByName: clinicId ? 'Partner clinic' : 'Blessing Okon',
				timeline,
				sampleId: reach >= 2 ? `S-${randomCode(6, '0123456789')}` : undefined,
				sampleCollectedAt: reach >= 2 ? t0 + 2 * 3_600_000 : undefined,
				sampleCollectedBy: reach >= 2 ? sciDoc.name : undefined
			});
			if (reach >= 1) {
				const inv = await createOrRefreshInvoice(ctx, (await ctx.db.get(orderId))!);
				if (s.pay !== 'none' && inv.billTo === 'patient')
					await applyPayment(ctx, { invoiceId: inv._id, amount: s.pay === 'full' ? inv.total : Math.round(inv.total / 2), method: s.ago % 2 ? 'POS / Card' : 'Bank Transfer', reference: `SEED-${randomCode(8)}`, channel: 'front_desk', recordedBy: 'Blessing Okon' });
			}
			if (reach >= 3) {
				for (const item of q.items) {
					const t = tests.find((x) => x._id === item.testId)!;
					await ctx.db.insert('results', {
						orderId, testId: t._id, testCode: t.code, testName: t.name,
						values: t.parameters.map((p, k) => {
							const value = sampleValue(p, !!s.abnormal && k === 0);
							const flag = p.kind === 'numeric' && p.refLow !== undefined && p.refHigh !== undefined ? (Number(value) > p.refHigh ? 'H' : Number(value) < p.refLow ? 'L' : 'N') : p.kind === 'option' && p.normal ? (value === p.normal ? 'N' : 'A') : undefined;
							return { name: p.name, value, unit: p.unit, ref: p.refText ?? (p.refLow !== undefined && p.refHigh !== undefined ? `${p.refLow} – ${p.refHigh}` : p.normal), flag };
						}),
						narrative: t.reportStyle === 'narrative' ? 'The uterus is anteverted and normal in size (7.2 × 4.1 cm) with homogeneous myometrial echotexture. Endometrial stripe measures 6 mm. Both ovaries are normal in size with follicles. No adnexal mass. No free fluid in the pouch of Douglas.\n\nIMPRESSION: Normal pelvic ultrasound.' : undefined,
						comment: s.abnormal && t.code === 'MP' ? 'Plasmodium falciparum trophozoites seen.' : undefined,
						enteredBy: sciDoc.name,
						enteredAt: t0 + 4 * 3_600_000
					});
				}
			}
			if (reach >= 5) {
				const reportId = await ctx.db.insert('reports', {
					reportNo: await ids.report(ctx), orderId, patientId: patient._id, clinicId, verificationCode: randomCode(10),
					summary: s.abnormal ? 'Malaria parasitaemia with elevated haemoglobin parameter noted. Clinical correlation advised.' : 'Results within reference limits.',
					certifiedBy: { userId: pathDoc._id, name: pathDoc.name, title: pathDoc.title!, council: pathDoc.council, licenseNo: pathDoc.licenseNo! },
					certifiedAt: t0 + 6 * 3_600_000,
					deliveries: reach >= 6 ? [{ channel: 'email', to: patient.email ?? '', at: t0 + 6 * 3_600_000, status: 'queued' }, { channel: 'whatsapp', to: patient.whatsapp ?? patient.phone, at: t0 + 6 * 3_600_000, status: 'queued' }, { channel: 'portal', to: 'Clinic & patient dashboards', at: t0 + 6 * 3_600_000, status: 'delivered' }] : []
				});
				await ctx.db.patch(orderId, { reportId });
			}
		}
		void adminDoc;
		return { ok: true };
	}
});
