import { ConvexError, v } from 'convex/values';
import { internalMutation } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { createAccount } from '../lib/accounts';
import { HOSPITAL_NAME } from '../lib/hospital';
import { ids, nextSeq, patientSearchText } from '../lib/server';
import { addToBill } from '../lib/hospitalServer';
import { rebuildClaimStats } from '../lib/hospitalStats';
import { priceOrder, step } from '../orders';

const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);

/**
 * Demo data for the GBridge General Hospital workspace. Run once after the
 * lab demo: `npx convex run hospital/seed:demo`. Passwords are local test
 * values only — never load demo data on a live system.
 */
export const demo = internalMutation({
	args: { force: v.optional(v.boolean()) },
	handler: async (ctx) => {
		if (await ctx.db.query('wards').first()) throw new ConvexError('Hospital demo data is already loaded.');
		const admin = await ctx.db.query('users').withIndex('by_role', (q) => q.eq('role', 'super_admin')).first();
		if (!admin) throw new ConvexError('Load the lab demo first (it creates the super admin and patients).');

		/* Staff ------------------------------------------------------- */
		const mk = (name: string, email: string, password: string, role: Doc<'users'>['role'], department: string, extra: Partial<Doc<'users'>> = {}) =>
			createAccount(ctx, { name, email, password, role, phone: `+23490${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, createdBy: admin._id, ...extra }).then(async (a) => {
				await ctx.db.patch(a.userId, { department, specialty: extra.specialty });
				return (await ctx.db.get(a.userId))!;
			});
		const md = await mk('Dr. Olusegun Adebayo', 'md@gbridgehospital.com', 'Hospital@12345', 'hospital_admin', 'Administration', { title: 'Medical Director, FWACS', council: 'MDCN', licenseNo: 'MDCN/28831' });
		const doc = await mk('Dr. Kemi Lawal', 'doctor@gbridgehospital.com', 'Doctor@12345', 'doctor', 'General Outpatient (GOPD)', { title: 'Senior Medical Officer', council: 'MDCN', licenseNo: 'MDCN/51207', specialty: 'Family Medicine' });
		const doc2 = await mk('Dr. Ibrahim Musa', 'doctor2@gbridgehospital.com', 'Doctor@12345', 'doctor', 'Internal Medicine', { title: 'Consultant Physician', council: 'MDCN', licenseNo: 'MDCN/39114', specialty: 'Internal Medicine' });
		const nurse = await mk('Nurse Grace Udo', 'nurse@gbridgehospital.com', 'Nurse@12345', 'nurse', 'Nursing Services', { title: 'Nursing Officer I', council: 'NMCN', licenseNo: 'NMCN/RN/88123' });
		const pharm = await mk('Pharm. Chinedu Obi', 'pharmacist@gbridgehospital.com', 'Pharma@12345', 'pharmacist', 'Pharmacy', { title: 'Principal Pharmacist', council: 'PCN', licenseNo: 'PCN/P/22019' });
		const nhis = await mk('Fatima Bello', 'nhis@gbridgehospital.com', 'Nhis@12345', 'nhis_officer', 'NHIS Desk', { title: 'NHIS Desk Officer' });
		const rec = await mk('Samuel Ojo', 'records@gbridgehospital.com', 'Records@12345', 'records_officer', 'Health Records', { title: 'Health Records Officer' });

		/* Tariff ------------------------------------------------------ */
		const services: [string, string, string, Doc<'hospitalServices'>['billCategory'], number, boolean][] = [
			['CONS-GP', 'General consultation', 'Consultation', 'consultation', 5000, true],
			['CONS-FU', 'Follow-up consultation', 'Consultation', 'consultation', 3000, true],
			['CONS-SPEC', 'Specialist consultation', 'Consultation', 'consultation', 10000, true],
			['CONS-EMG', 'Emergency consultation', 'Consultation', 'consultation', 8000, true],
			['ANC-VISIT', 'Antenatal clinic visit', 'Maternity', 'maternity', 4000, true],
			['ANC-BOOK', 'Antenatal booking package', 'Maternity', 'maternity', 25000, true],
			['DEL-SVD', 'Normal delivery (SVD)', 'Maternity', 'maternity', 60000, true],
			['PROC-DRS', 'Wound dressing', 'Procedure', 'procedure', 2500, true],
			['PROC-SUT', 'Suturing of laceration', 'Procedure', 'procedure', 8000, true],
			['PROC-IVC', 'IV cannulation & infusion setup', 'Nursing', 'procedure', 3000, true],
			['PROC-CATH', 'Urinary catheterisation', 'Nursing', 'procedure', 4000, true],
			['THR-MIN', 'Minor surgery (theatre)', 'Theatre', 'procedure', 75000, false],
			['THR-APP', 'Appendicectomy', 'Theatre', 'procedure', 350000, true],
			['IMG-USS', 'Obstetric ultrasound (in-house)', 'Imaging', 'imaging', 8000, true],
			['PHY-SESS', 'Physiotherapy session', 'Physiotherapy', 'procedure', 6000, false],
			['DENT-EXT', 'Dental extraction', 'Dental', 'procedure', 12000, true],
			['MED-REP', 'Medical report / fitness certificate', 'Other', 'other', 10000, false]
		];
		for (const [code, name, category, billCategory, price, nhisCovered] of services)
			await ctx.db.insert('hospitalServices', { code, name, category, billCategory, price, nhisCovered, active: true });

		/* Wards & beds ------------------------------------------------ */
		const wardSeeds = [
			{ name: 'Male Medical Ward', type: 'General (Male)', floor: 'Ground floor', rate: 8000, beds: 8, prefix: 'MM' },
			{ name: 'Female Medical Ward', type: 'General (Female)', floor: 'Ground floor', rate: 8000, beds: 8, prefix: 'FM' },
			{ name: 'Children’s Ward', type: 'Paediatrics', floor: 'First floor', rate: 7000, beds: 6, prefix: 'CW' },
			{ name: 'Maternity Ward', type: 'Maternity', floor: 'First floor', rate: 10000, beds: 6, prefix: 'MT' },
			{ name: 'Intensive Care Unit', type: 'Intensive Care (ICU)', floor: 'Second floor', rate: 45000, beds: 4, prefix: 'ICU' },
			{ name: 'Private Suites', type: 'Private Suite', floor: 'Second floor', rate: 25000, beds: 4, prefix: 'PS' }
		];
		const bedIds: Record<string, Id<'beds'>[]> = {};
		const wardIds: Record<string, Id<'wards'>> = {};
		for (const w of wardSeeds) {
			const id = await ctx.db.insert('wards', { name: w.name, type: w.type, floor: w.floor, dailyRate: w.rate, nurseInCharge: 'Nurse Grace Udo', active: true });
			wardIds[w.prefix] = id;
			bedIds[w.prefix] = [];
			for (let i = 1; i <= w.beds; i++) bedIds[w.prefix].push(await ctx.db.insert('beds', { wardId: id, label: `${w.prefix}-${String(i).padStart(2, '0')}`, status: i === 3 ? 'cleaning' : 'available' }));
		}

		/* Pharmacy stock --------------------------------------------- */
		const drugSeeds: [string, string, string, 'medication' | 'supply', string, string, number, number, number, number, string, boolean][] = [
			['TAB RULOX', 'Magnesium/aluminium hydroxide', 'ANTI ULCER', 'medication', 'Tablet', 'Tablets', 750, 450, 5, 20, iso(820), true],
			['RULOX SUSP 200ML', 'Antacid suspension', 'ANTI ULCER', 'medication', 'Suspension', 'Bottles', 4200, 2800, 5, 10, iso(820), true],
			['TAB THEOCLAV 1000MG', 'Amoxicillin/clavulanate', 'ANTIBIOTICS', 'medication', 'Tablet', 'Tablets', 6100, 4300, 4, 10, iso(520), true],
			['TAB AQUACLAV 625MG', 'Amoxicillin/clavulanate', 'ANTIBIOTICS', 'medication', 'Tablet', 'Tablets', 5000, 3500, 6, 10, iso(520), true],
			['ARTEMETHER-LUMEFANTRINE 80/480', 'Coartem-type ACT', 'ANTIMALARIALS', 'medication', 'Tablet', 'Tablets', 250, 140, 420, 120, iso(400), true],
			['INJ ARTESUNATE 120MG', 'Artesunate', 'ANTIMALARIALS', 'medication', 'Injection', 'Vials', 2800, 1900, 60, 20, iso(300), true],
			['TAB PARACETAMOL 500MG', 'Paracetamol', 'ANALGESICS', 'medication', 'Tablet', 'Tablets', 20, 8, 2400, 500, iso(700), true],
			['INJ DICLOFENAC 75MG', 'Diclofenac sodium', 'ANALGESICS', 'medication', 'Injection', 'Ampoules', 350, 180, 90, 30, iso(60), true],
			['TAB AMLODIPINE 10MG', 'Amlodipine', 'ANTIHYPERTENSIVES', 'medication', 'Tablet', 'Tablets', 60, 30, 600, 150, iso(640), true],
			['TAB LISINOPRIL 10MG', 'Lisinopril', 'ANTIHYPERTENSIVES', 'medication', 'Tablet', 'Tablets', 80, 45, 90, 120, iso(500), true],
			['TAB METFORMIN 500MG', 'Metformin', 'ANTIDIABETICS', 'medication', 'Tablet', 'Tablets', 40, 18, 900, 200, iso(560), true],
			['CAP OMEPRAZOLE 20MG', 'Omeprazole', 'ANTI ULCER', 'medication', 'Capsule', 'Capsules', 70, 35, 480, 100, iso(45), true],
			['SYR AMOXICILLIN 125MG/5ML', 'Amoxicillin', 'ANTIBIOTICS', 'medication', 'Suspension', 'Bottles', 1500, 900, 40, 15, iso(250), true],
			['INJ CEFTRIAXONE 1G', 'Ceftriaxone', 'ANTIBIOTICS', 'medication', 'Injection', 'Vials', 1800, 1100, 75, 25, iso(380), true],
			['TAB LORATADINE 10MG', 'Loratadine', 'ANTIHISTAMINES', 'medication', 'Tablet', 'Tablets', 90, 40, 300, 60, iso(610), false],
			['TAB FOLIC ACID 5MG', 'Folic acid', 'ANTENATAL', 'medication', 'Tablet', 'Tablets', 10, 4, 1500, 300, iso(700), true],
			['TAB FERROUS SULPHATE 200MG', 'Ferrous sulphate', 'ANTENATAL', 'medication', 'Tablet', 'Tablets', 15, 6, 1100, 300, iso(700), true],
			['NORMAL SALINE 0.9% 500ML', 'Sodium chloride', 'IV FLUIDS', 'medication', 'Infusion', 'Bags', 900, 550, 80, 40, iso(400), true],
			['DEXTROSE SALINE 500ML', 'Dextrose 4.3%/saline', 'IV FLUIDS', 'medication', 'Infusion', 'Bags', 950, 580, 35, 40, iso(400), true],
			['GAUZE ROLL 10CM', 'Absorbent gauze', 'DRESSINGS & CONSUMABLES', 'supply', 'Consumable', 'Rolls', 600, 300, 120, 30, iso(1200), true],
			['SURGICAL GLOVES (PAIR)', 'Latex gloves, sterile', 'SURGICAL SUPPLIES', 'supply', 'Consumable', 'Pieces', 250, 120, 600, 200, iso(900), true],
			['IV CANNULA 20G', 'IV cannula', 'SURGICAL SUPPLIES', 'supply', 'Consumable', 'Pieces', 400, 180, 140, 50, iso(900), true]
		];
		const drugId: Record<string, Id<'drugs'>> = {};
		for (const [i, [name, genericName, category, kind, form, unit, unitPrice, costPrice, qty, reorder, expiry, nhisCovered]] of drugSeeds.entries()) {
			const id = await ctx.db.insert('drugs', {
				code: `#${kind === 'medication' ? 'D' : 'S'}${String(1600 + i * 37)}`,
				name, genericName, category, kind, form, unit, unitPrice, costPrice, quantity: qty, reorderLevel: reorder,
				location: kind === 'supply' ? 'Main Pharmacy' : i % 3 === 0 ? 'OPD Pharmacy' : 'Main Pharmacy',
				batchNo: `B${2600 + i}`, expiryDate: expiry, lastRestockAt: Date.now() - (i + 2) * DAY, nhisCovered, active: true
			});
			drugId[name] = id;
			await ctx.db.insert('stockMovements', { drugId: id, type: 'restock', quantity: qty, balance: qty, note: 'Opening stock', byName: pharm.name });
		}

		/* Insurers & plans ------------------------------------------- */
		const cov = (o: Partial<Doc<'insurancePlans'>['coverage']> = {}) => ({ consultation: true, drugs: true, labs: true, imaging: true, inpatient: true, procedure: true, maternity: true, ...o });
		const insurers = [
			{ code: 'NHIA', name: 'National Health Insurance Authority (NHIA)', type: 'NHIA (Federal)', reg: 'NHIA/HQ', terms: 60, plans: [
				{ name: 'NHIA Formal Sector', scheme: 'Formal Sector Social Health Insurance Programme (FSSHIP)', cap: 750, drug: 10, cons: 0, limit: undefined, pa: 30000, coverage: cov() },
				{ name: 'BHCPF Basic Package', scheme: 'Basic Health Care Provision Fund (BHCPF)', cap: 500, drug: 0, cons: 0, limit: 150000, pa: 20000, coverage: cov({ imaging: false, procedure: false }) }
			] },
			{ code: 'LSHS', name: 'Lagos State Health Scheme (Demo)', type: 'State Health Insurance Agency', reg: 'LSHS/REG/014', terms: 45, plans: [
				{ name: 'Ilera Eko Individual', scheme: 'State Contributory Scheme', cap: 650, drug: 10, cons: 0, limit: 300000, pa: 25000, coverage: cov() }
			] },
			{ code: 'CRV', name: 'Crestview Health HMO (Demo)', type: 'Private HMO', reg: 'NHIA/HMO/0121', terms: 30, plans: [
				{ name: 'Crestview Gold', scheme: 'Corporate Group Plan', cap: 2500, drug: 0, cons: 0, limit: 2000000, pa: 50000, coverage: cov() },
				{ name: 'Crestview Bronze', scheme: 'Private HMO Retail Plan', cap: 1200, drug: 10, cons: 10, limit: 500000, pa: 30000, coverage: cov({ maternity: false }) }
			] },
			{ code: 'SPH', name: 'Sapphire Care HMO (Demo)', type: 'Private HMO', reg: 'NHIA/HMO/0207', terms: 30, plans: [
				{ name: 'Sapphire Family Plus', scheme: 'Private HMO Retail Plan', cap: 1800, drug: 10, cons: 0, limit: 1000000, pa: 40000, coverage: cov() }
			] }
		];
		const planIds: Record<string, Id<'insurancePlans'>> = {};
		const hmoIds: Record<string, Id<'hmos'>> = {};
		for (const h of insurers) {
			const hid = await ctx.db.insert('hmos', { code: h.code, name: h.name, type: h.type, nhiaRegNo: h.reg, email: `claims@${h.code.toLowerCase()}.example.com`, claimsEmail: `claims@${h.code.toLowerCase()}.example.com`, phone: '+2347000000000', contactPerson: 'Provider Relations Desk', paymentTermsDays: h.terms, active: true });
			hmoIds[h.code] = hid;
			for (const p of h.plans)
				planIds[p.name] = await ctx.db.insert('insurancePlans', { hmoId: hid, name: p.name, scheme: p.scheme, capitationRate: p.cap, drugCopayPercent: p.drug, consultationCopayPercent: p.cons, coverage: p.coverage, annualLimit: p.limit, paRequiredAbove: p.pa, active: true });
		}

		/* Patients ---------------------------------------------------- */
		const existing = await ctx.db.query('patients').order('asc').take(8);
		const newPatients = [
			{ firstName: 'Musa', lastName: 'Abdullahi', gender: 'Male', dob: '1968-02-14', phone: '+2348031110001', email: 'musa.abdullahi@example.com', bloodGroup: 'B+', genotype: 'AA', chronicConditions: 'Hypertension' },
			{ firstName: 'Ngozi', lastName: 'Okeke', gender: 'Female', dob: '1996-08-21', phone: '+2348031110002', email: 'ngozi.okeke@example.com', bloodGroup: 'O+', genotype: 'AS' },
			{ firstName: 'Tobi', lastName: 'Adeyemi', gender: 'Male', dob: '2019-05-03', phone: '+2348031110003', bloodGroup: 'O+', genotype: 'SS', nokName: 'Funke Adeyemi', nokPhone: '+2348031110004', nokRelationship: 'Parent' }
		];
		const hp: Id<'patients'>[] = [];
		for (const p of newPatients) {
			const patientNo = await ids.patient(ctx);
			hp.push(await ctx.db.insert('patients', { ...p, address: 'Lekki Phase 1, Lagos', state: 'Lagos', whatsapp: p.phone, source: 'hospital', consentToMessaging: true, createdBy: rec._id, patientNo, searchText: patientSearchText({ ...p, patientNo }) }));
		}
		const P = [...hp, ...existing.map((e) => e._id)];

		/* Enrolments -------------------------------------------------- */
		const enrol = async (pid: Id<'patients'>, no: string, hmo: string, plan: string, opts: Partial<Doc<'enrolments'>> = {}) =>
			ctx.db.insert('enrolments', { enroleeNo: no, patientId: pid, hmoId: hmoIds[hmo], planId: planIds[plan], membership: 'principal', employer: 'Federal Civil Service', primaryFacility: HOSPITAL_NAME, validFrom: iso(-200), validTo: iso(165), status: 'active', createdBy: nhis._id, ...opts });
		const e0 = await enrol(P[0], 'NHIA-LA-0048213', 'NHIA', 'NHIA Formal Sector');
		const e1 = await enrol(P[1], 'NHIA-LA-0048214', 'NHIA', 'NHIA Formal Sector', { membership: 'spouse', principalId: e0 });
		await enrol(P[2], 'NHIA-LA-0048215', 'NHIA', 'NHIA Formal Sector', { membership: 'child', principalId: e0 });
		const e3 = await enrol(P[3], 'CRV/GLD/22091', 'CRV', 'Crestview Gold', { employer: 'Zenith Logistics Ltd' });
		await enrol(P[4], 'LSHS-IE-771045', 'LSHS', 'Ilera Eko Individual', { employer: undefined });
		await enrol(P[5], 'SPH/FAM/10088', 'SPH', 'Sapphire Family Plus', { validTo: iso(18), employer: undefined });
		await enrol(P[6], 'CRV/BRZ/30551', 'CRV', 'Crestview Bronze', { status: 'expired', validTo: iso(-12), employer: undefined });

		/* Appointments ------------------------------------------------ */
		const today9 = new Date();
		today9.setHours(9, 30, 0, 0);
		const appt = async (pid: Id<'patients'>, at: number, d: Doc<'users'>, dept: string, type: string, status: Doc<'appointments'>['status'], reason: string) =>
			ctx.db.insert('appointments', { appointmentNo: await ids.seq(ctx, 'APT', 'appointment'), patientId: pid, doctorId: d._id, doctorName: d.name, department: dept, type, scheduledAt: at, reason, status, createdBy: rec._id });
		await appt(P[8], today9.getTime() + 2 * 3600_000, doc, 'General Outpatient (GOPD)', 'OnSite', 'upcoming', 'Review of malaria treatment');
		await appt(P[4], today9.getTime() + 4 * 3600_000, doc2, 'Internal Medicine', 'OnSite', 'upcoming', 'Hypertension clinic');
		await appt(P[1], today9.getTime() + DAY, doc, 'Obstetrics & Gynaecology', 'Antenatal', 'upcoming', 'ANC booking');
		await appt(P[7], today9.getTime() + 2 * DAY, doc2, 'Internal Medicine', 'Telehealth', 'upcoming', 'Diabetes follow-up');
		await appt(P[9], today9.getTime() - DAY, doc, 'General Outpatient (GOPD)', 'OnSite', 'no_show', 'Routine check');
		await appt(P[6], today9.getTime() - 2 * DAY, doc, 'General Outpatient (GOPD)', 'Follow-up', 'cancelled', 'Follow-up');

		/* OPD visits today ------------------------------------------- */
		const consult = (await ctx.db.query('hospitalServices').withIndex('by_code', (q) => q.eq('code', 'CONS-GP')).unique())!;
		const visit = async (pid: Id<'patients'>, o: Partial<Doc<'visits'>>, payer: Doc<'visits'>['payer'], enrolmentId?: Id<'enrolments'>) => {
			const visitNo = await ids.seq(ctx, 'OPD', 'visit');
			const queueNo = await nextSeq(ctx, `queue-${iso(0)}`);
			const id = await ctx.db.insert('visits', { visitNo, queueNo, patientId: pid, type: 'new', department: 'General Outpatient (GOPD)', payer, enrolmentId, status: 'waiting', createdBy: rec._id, createdByName: rec.name, ...o });
			await addToBill(ctx, { patientId: pid, visitId: id, payer, enrolmentId }, [{ description: consult.name, category: 'consultation', quantity: 1, unitPrice: consult.price, ref: visitNo }]);
			return id;
		};
		const vitals = { bp: '128/84', pulse: '88', temp: '38.4', respRate: '20', spo2: '97', weight: '72', height: '170', at: Date.now(), by: nurse.name };
		await visit(P[9], { complaints: 'Fever and headache for 3 days' }, 'self');
		await visit(P[10], { complaints: 'Cough, catarrh', status: 'triaged', vitals: { ...vitals, temp: '37.6' }, triageLevel: 'green', triagedByName: nurse.name, doctorId: doc._id, doctorName: doc.name }, 'self');
		const v3 = await visit(P[1], { complaints: 'Abdominal pain, vomiting', status: 'in_consultation', vitals, triageLevel: 'yellow', triagedByName: nurse.name, doctorId: doc._id, doctorName: doc.name, consultedAt: Date.now() - 1200_000, history: 'Epigastric pain worse after meals, 2 weeks.', examination: 'Epigastric tenderness, no guarding.', diagnoses: ['K29.7 Gastritis / Peptic ulcer disease'] }, 'nhis', e1);
		const v4 = await visit(P[3], { complaints: 'Fever, joint pains', status: 'completed', vitals, triageLevel: 'yellow', doctorId: doc2._id, doctorName: doc2.name, consultedAt: Date.now() - 7200_000, completedAt: Date.now() - 5400_000, diagnoses: ['B54 Malaria, unspecified'], plan: 'ACT for 3 days, paracetamol, review if not better in 72h.' }, 'hmo', e3);
		await visit(P[2], { type: 'emergency', department: 'Emergency & Accident', complaints: 'Sickle cell crisis — severe bone pain', status: 'triaged', triageLevel: 'red', vitals: { ...vitals, temp: '38.9', pulse: '118' }, triagedByName: nurse.name }, 'nhis', (await ctx.db.query('enrolments').withIndex('by_enrolee', (q) => q.eq('enroleeNo', 'NHIA-LA-0048215')).unique())!._id);

		/* Prescriptions ---------------------------------------------- */
		const rxItem = (name: string, dosage: string, frequency: string, days: number, quantity: number, route = 'Oral (PO)') => ({ drugId: drugId[name], name, dosage, frequency, route, days, quantity, unitPrice: drugSeeds.find((d) => d[0] === name)![6] });
		const rx1Items = [rxItem('CAP OMEPRAZOLE 20MG', '20mg', 'bd', 14, 28), rxItem('RULOX SUSP 200ML', '10ml', 'tds', 7, 1)];
		await ctx.db.insert('prescriptions', { rxNo: await ids.seq(ctx, 'RX', 'prescription'), patientId: P[1], visitId: v3, prescriberId: doc._id, prescriberName: doc.name, items: rx1Items, payer: 'nhis', enrolmentId: e1, total: rx1Items.reduce((s, i) => s + i.quantity * i.unitPrice, 0), status: 'pending', notes: 'Take omeprazole 30 minutes before meals.' });
		const rx2Items = [rxItem('ARTEMETHER-LUMEFANTRINE 80/480', '1 tablet', 'bd', 3, 6), rxItem('TAB PARACETAMOL 500MG', '1g', 'tds', 3, 18)];
		await ctx.db.insert('prescriptions', { rxNo: await ids.seq(ctx, 'RX', 'prescription'), patientId: P[3], visitId: v4, prescriberId: doc2._id, prescriberName: doc2.name, items: rx2Items.map((i) => ({ ...i, dispensed: i.quantity })), payer: 'hmo', enrolmentId: e3, total: rx2Items.reduce((s, i) => s + i.quantity * i.unitPrice, 0), status: 'dispensed', dispensedAt: Date.now() - 5000_000, dispensedByName: pharm.name });
		await addToBill(ctx, { patientId: P[3], visitId: v4, payer: 'hmo', enrolmentId: e3 }, rx2Items.map((i) => ({ description: `${i.name} × ${i.quantity}`, category: 'drugs' as const, quantity: i.quantity, unitPrice: i.unitPrice })));

		/* Lab request from the hospital ------------------------------ */
		const tests = await ctx.db.query('tests').collect();
		const pick = (codes: string[]) => tests.filter((t) => codes.includes(t.code)).map((t) => t._id);
		const mpFbc = pick(['MP', 'FBC']);
		if (mpFbc.length) {
			const priced = await priceOrder(ctx, mpFbc, undefined);
			const orderNo = await ids.order(ctx);
			await ctx.db.insert('orders', { orderNo, patientId: P[3], source: 'hospital', referringFacility: HOSPITAL_NAME, practitioner: { fullName: doc2.name, role: 'Consultant Physician', council: 'MDCN', licenseNo: doc2.licenseNo! }, hospitalVisitId: v4, priority: 'urgent', clinicalNotes: 'Fever, joint pains', provisionalDiagnosis: 'Malaria', ...priced, amountPaid: 0, status: 'confirmed', paymentStatus: 'hospital_bill', createdBy: doc2._id, createdByName: doc2.name, timeline: [step('requested', doc2, `Sent from ${HOSPITAL_NAME}`), step('confirmed', 'System', 'Charged to the hospital bill')] });
			await addToBill(ctx, { patientId: P[3], visitId: v4, payer: 'hmo', enrolmentId: e3 }, priced.items.map((i) => ({ description: `Lab: ${i.name}`, category: 'labs' as const, quantity: 1, unitPrice: i.net, ref: orderNo })));
		}

		/* Admissions -------------------------------------------------- */
		const admit = async (pid: Id<'patients'>, prefix: string, bedIdx: number, daysAgo: number, reason: string, diagnosis: string, payer: Doc<'admissions'>['payer'], enrolmentId?: Id<'enrolments'>, paCode?: string) => {
			const bed = bedIds[prefix][bedIdx];
			const ward = (await ctx.db.get(wardIds[prefix]))!;
			const at = Date.now() - daysAgo * DAY;
			const id = await ctx.db.insert('admissions', { admissionNo: await ids.seq(ctx, 'ADM', 'admission'), patientId: pid, wardId: ward._id, bedId: bed, doctorId: doc2._id, doctorName: doc2.name, reason, diagnosis, payer, enrolmentId, paCode, status: 'admitted', admittedAt: at, bedHistory: [{ at, wardName: ward.name, bed: (await ctx.db.get(bed))!.label, by: nurse.name }], createdBy: doc2._id });
			await ctx.db.patch(bed, { status: 'occupied', admissionId: id });
			await ctx.db.insert('clinicalNotes', { patientId: pid, admissionId: id, kind: 'ward_round', body: `Admitted with ${reason.toLowerCase()}. Plan: IV fluids, analgesia, monitor vitals 4-hourly.`, authorId: doc2._id, authorName: doc2.name, authorRole: 'doctor' });
			await ctx.db.insert('clinicalNotes', { patientId: pid, admissionId: id, kind: 'nursing', body: 'Patient comfortable overnight. Took fluids orally.', vitals: { bp: '122/78', pulse: '84', temp: '37.2', spo2: '98', at: Date.now() - 3600_000, by: nurse.name }, authorId: nurse._id, authorName: nurse.name, authorRole: 'nurse' });
			return id;
		};
		const pa = await ctx.db.insert('preauths', { paNo: await ids.seq(ctx, 'PAR', 'preauth', 5), enrolmentId: e0, patientId: P[0], hmoId: hmoIds.NHIA, service: 'Admission — Male Medical Ward (5 days)', diagnosis: 'I10 Essential (primary) hypertension — uncontrolled', estimatedCost: 85000, status: 'used', code: 'NHIA-482913', approvedAmount: 85000, validUntil: Date.now() + 5 * DAY, requestedByName: doc2.name, decidedByName: nhis.name, decidedAt: Date.now() - 2 * DAY });
		const a1 = await admit(P[0], 'MM', 0, 2, 'Hypertensive urgency', 'I10 Essential (primary) hypertension', 'nhis', e0, 'NHIA-482913');
		await ctx.db.patch(pa, { admissionId: a1 });
		await admit(P[8], 'FM', 1, 1, 'Severe malaria with vomiting', 'B50.9 Plasmodium falciparum malaria', 'self');
		await ctx.db.insert('preauths', { paNo: await ids.seq(ctx, 'PAR', 'preauth', 5), enrolmentId: e3, patientId: P[3], hmoId: hmoIds.CRV, service: 'Abdominal ultrasound + specialist review', diagnosis: 'R10.4 Abdominal pain', estimatedCost: 45000, status: 'requested', justification: 'Persistent right iliac fossa pain; rule out appendicitis.', requestedByName: doc.name });

		/* Past bills and claims -------------------------------------- */
		const pastClaim = async (pid: Id<'patients'>, enrolmentId: Id<'enrolments'>, hmo: string, daysAgo: number, status: Doc<'claims'>['status'], lines: { description: string; category: Doc<'hospitalBills'>['lines'][number]['category']; quantity: number; unitPrice: number }[], paid = 0) => {
			const billId = (await addToBill(ctx, { patientId: pid, payer: hmo === 'NHIA' ? 'nhis' : 'hmo', enrolmentId }, lines))!;
			const bill = (await ctx.db.get(billId))!;
			await ctx.db.patch(billId, { amountPaid: bill.patientTotal, status: 'paid', payments: bill.patientTotal ? [{ at: Date.now() - daysAgo * DAY, amount: bill.patientTotal, method: 'Cash', reference: `HRC-${daysAgo}`, byName: rec.name }] : [] });
			const at = Date.now() - daysAgo * DAY;
			const claimId = await ctx.db.insert('claims', {
				claimNo: await ids.seq(ctx, 'CLM', 'claim'), hmoId: hmoIds[hmo], enrolmentId, patientId: pid, billId,
				diagnosis: 'B54 Malaria, unspecified', lines: bill.lines.filter((l) => l.covered > 0).map((l) => ({ description: l.description, category: l.category, quantity: l.quantity, unitPrice: l.covered / l.quantity, amount: l.covered })),
				amount: bill.coveredTotal, approvedAmount: ['approved', 'part_paid', 'paid'].includes(status) ? bill.coveredTotal : undefined, paidAmount: paid,
				status, serviceDate: at, batch: new Date(at).toISOString().slice(0, 7), submittedAt: status === 'draft' ? undefined : at + DAY, paidAt: status === 'paid' ? at + 20 * DAY : undefined,
				history: [{ at, status: 'draft', by: nhis.name }, ...(status !== 'draft' ? [{ at: at + DAY, status, by: nhis.name, note: status === 'queried' ? 'HMO asked for the lab result attachment.' : undefined }] : [])]
			});
			await ctx.db.patch(billId, { claimId });
		};
		const visitLines = (extra = 0) => [
			{ description: 'General consultation', category: 'consultation' as const, quantity: 1, unitPrice: 5000 },
			{ description: 'Lab: Malaria Parasite', category: 'labs' as const, quantity: 1, unitPrice: 2500 },
			{ description: 'ARTEMETHER-LUMEFANTRINE 80/480 × 6', category: 'drugs' as const, quantity: 6, unitPrice: 250 },
			...(extra ? [{ description: 'IV cannulation & infusion setup', category: 'procedure' as const, quantity: 1, unitPrice: extra }] : [])
		];
		await pastClaim(P[0], e0, 'NHIA', 75, 'paid', visitLines(), 0);
		await pastClaim(P[1], e1, 'NHIA', 40, 'approved', visitLines(3000));
		await pastClaim(P[3], e3, 'CRV', 25, 'submitted', visitLines(3000));
		await pastClaim(P[3], e3, 'CRV', 12, 'queried', visitLines());
		await pastClaim(P[0], e0, 'NHIA', 5, 'draft', visitLines());
		await ctx.db.patch((await ctx.db.query('claims').withIndex('by_status', (q) => q.eq('status', 'paid')).first())!._id, { paidAmount: (await ctx.db.query('claims').withIndex('by_status', (q) => q.eq('status', 'paid')).first())!.amount });
		await ctx.db.insert('capitationPayments', { hmoId: hmoIds.NHIA, month: new Date(Date.now() - 31 * DAY).toISOString().slice(0, 7), enrolees: 3, expected: 2250, received: 2250, reference: 'NHIA-CAP-1125', receivedAt: Date.now() - 20 * DAY, recordedByName: nhis.name });

		/* Tasks & roster --------------------------------------------- */
		const task = (title: string, assignee: Doc<'users'>, priority: Doc<'tasks'>['priority'], status: Doc<'tasks'>['status'], dueIn: number, department: string) =>
			ctx.db.insert('tasks', { title, assigneeId: assignee._id, assigneeName: assignee.name, priority, status, dueAt: Date.now() + dueIn * 3600_000, department, createdBy: md._id, createdByName: md.name });
		await task('Restock Lisinopril 10mg (below reorder level)', pharm, 'high', 'todo', 6, 'Pharmacy');
		await task('Submit December NHIA claims batch', nhis, 'urgent', 'in_progress', 24, 'NHIS Desk');
		await task('Ward round summary for Male Medical Ward', doc2, 'normal', 'todo', 4, 'Internal Medicine');
		await task('Check emergency trolley and oxygen cylinders', nurse, 'high', 'done', -2, 'Nursing Services');
		await task('Reconcile yesterday’s cash receipts', rec, 'normal', 'todo', 10, 'Health Records');

		const monday = new Date();
		monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
		const roster: [Doc<'users'>, Doc<'shifts'>['shift'], string][] = [
			[doc, 'morning', 'General Outpatient (GOPD)'], [doc2, 'afternoon', 'Internal Medicine'], [nurse, 'morning', 'Nursing Services'],
			[pharm, 'morning', 'Pharmacy'], [nhis, 'morning', 'NHIS Desk'], [rec, 'morning', 'Health Records']
		];
		for (let d = 0; d < 7; d++) {
			const date = new Date(monday.getTime() + d * DAY).toISOString().slice(0, 10);
			for (const [i, [u, s, dept]] of roster.entries()) {
				if ((d + i) % 7 === 6) continue; // a day off each
				const shift = d >= 5 && u.role === 'doctor' ? 'on_call' : (d + i) % 5 === 4 && u.role === 'nurse' ? 'night' : s;
				const isToday = date === iso(0);
				await ctx.db.insert('shifts', { staffId: u._id, staffName: u.name, staffRole: u.title ?? u.role, department: dept, date, shift, status: date < iso(0) ? 'completed' : isToday && i < 3 ? 'checked_in' : 'scheduled', checkInAt: isToday && i < 3 ? Date.now() - 3 * 3600_000 : undefined });
			}
		}
		await rebuildClaimStats(ctx);
		return { staff: 7, wards: wardSeeds.length, drugs: drugSeeds.length, insurers: insurers.length };
	}
});
