/**
 * Shared vocabularies for the GBridge General Hospital workspace and the
 * NHIS / health-insurance module. Imported by Convex functions and the UI.
 */

export const HOSPITAL_NAME = 'GBridge General Hospital';
export const HOSPITAL_SHORT = 'GBridge GH';
export const HOSPITAL_NHIA_CODE = 'NHIA/LA/HCF/0457';

export const HOSPITAL_ROLE_LIST = ['hospital_admin', 'doctor', 'nurse', 'pharmacist', 'nhis_officer', 'records_officer'] as const;
export type HospitalRole = (typeof HOSPITAL_ROLE_LIST)[number];

/** Everyone who may open the hospital workspace (super admins oversee every workspace). */
export const HOSPITAL_ACCESS = ['super_admin', ...HOSPITAL_ROLE_LIST] as const;
export const H_ADMIN = ['super_admin', 'hospital_admin'] as const;
export const H_CLINICAL = ['super_admin', 'hospital_admin', 'doctor', 'nurse'] as const;
export const H_PRESCRIBERS = ['super_admin', 'hospital_admin', 'doctor'] as const;
export const H_FRONT = ['super_admin', 'hospital_admin', 'records_officer', 'nurse', 'nhis_officer'] as const;
export const H_PHARMACY = ['super_admin', 'hospital_admin', 'pharmacist'] as const;
export const H_NHIS = ['super_admin', 'hospital_admin', 'nhis_officer'] as const;
export const H_BILLING = ['super_admin', 'hospital_admin', 'records_officer', 'nhis_officer'] as const;

export const HOSPITAL_DEPARTMENTS = [
	'General Outpatient (GOPD)',
	'Emergency & Accident',
	'Internal Medicine',
	'Paediatrics',
	'Obstetrics & Gynaecology',
	'Surgery',
	'Family Medicine',
	'Dental',
	'Ophthalmology',
	'Physiotherapy',
	'Pharmacy',
	'Nursing Services',
	'Health Records',
	'NHIS Desk',
	'Administration'
];

export const VISIT_TYPES = { new: 'New visit', follow_up: 'Follow-up', emergency: 'Emergency', antenatal: 'Antenatal' } as const;

export const VISIT_STATUS = {
	waiting: { label: 'Waiting', tone: 'amber' },
	triaged: { label: 'Triaged', tone: 'sky' },
	in_consultation: { label: 'In Consultation', tone: 'violet' },
	awaiting_results: { label: 'Awaiting Results', tone: 'orange' },
	completed: { label: 'Completed', tone: 'emerald' },
	admitted: { label: 'Admitted', tone: 'indigo' },
	cancelled: { label: 'Cancelled', tone: 'slate' }
} as const;
export type VisitStatus = keyof typeof VISIT_STATUS;

export const TRIAGE_LEVELS = {
	green: { label: 'Non-urgent', tone: 'emerald' },
	yellow: { label: 'Urgent', tone: 'amber' },
	red: { label: 'Emergency', tone: 'rose' }
} as const;

export const APPOINTMENT_STATUS = {
	upcoming: { label: 'Upcoming', tone: 'amber' },
	ongoing: { label: 'Ongoing', tone: 'sky' },
	completed: { label: 'Completed', tone: 'emerald' },
	no_show: { label: 'No Show', tone: 'slate' },
	cancelled: { label: 'Cancelled', tone: 'rose' },
	rescheduled: { label: 'Rescheduled', tone: 'violet' }
} as const;
export const APPOINTMENT_TYPES = ['OnSite', 'Telehealth', 'Follow-up', 'Antenatal', 'Procedure'];

export const PAYERS = {
	self: 'Self-pay (Out of pocket)',
	nhis: 'NHIS / NHIA',
	hmo: 'Private HMO',
	corporate: 'Corporate / Retainership'
} as const;
export type Payer = keyof typeof PAYERS;

export const WARD_TYPES = ['General (Male)', 'General (Female)', 'Paediatrics', 'Maternity', 'Intensive Care (ICU)', 'Private Suite', 'Isolation', 'Surgical', 'Emergency Observation'];

export const BED_STATUS = {
	available: { label: 'Available', tone: 'emerald' },
	occupied: { label: 'Occupied', tone: 'brand' },
	cleaning: { label: 'Cleaning', tone: 'amber' },
	maintenance: { label: 'Maintenance', tone: 'slate' }
} as const;

export const ADMISSION_STATUS = {
	admitted: { label: 'Admitted', tone: 'indigo' },
	discharged: { label: 'Discharged', tone: 'emerald' },
	referred: { label: 'Referred Out', tone: 'violet' },
	deceased: { label: 'Deceased', tone: 'slate' }
} as const;
export const DISCHARGE_TYPES = {
	routine: 'Routine discharge',
	against_advice: 'Discharged against medical advice',
	referred: 'Referred to another facility',
	deceased: 'Deceased'
} as const;

export const NOTE_KINDS = { progress: 'Doctor progress note', ward_round: 'Ward round', nursing: 'Nursing note', procedure: 'Procedure note' } as const;

/** Short ICD-10 aligned list for the diagnosis dropdowns. */
export const DIAGNOSES = [
	'B54 Malaria, unspecified',
	'B50.9 Plasmodium falciparum malaria',
	'A01.0 Typhoid fever',
	'J06.9 Upper respiratory tract infection',
	'J18.9 Pneumonia, unspecified',
	'N39.0 Urinary tract infection',
	'I10 Essential (primary) hypertension',
	'E11.9 Type 2 diabetes mellitus',
	'D64.9 Anaemia, unspecified',
	'D57.1 Sickle cell disease without crisis',
	'D57.0 Sickle cell crisis',
	'K29.7 Gastritis / Peptic ulcer disease',
	'A09 Gastroenteritis and diarrhoea',
	'O80 Normal delivery',
	'O24.4 Gestational diabetes',
	'O14.9 Pre-eclampsia',
	'K35.8 Acute appendicitis',
	'S06.0 Head injury (concussion)',
	'T14.1 Open wound / Laceration',
	'B20 HIV disease',
	'A15.0 Pulmonary tuberculosis',
	'M54.5 Low back pain',
	'R50.9 Fever, unspecified',
	'Z00.0 General medical examination'
];

export const DRUG_CATEGORIES = [
	'ANTIMALARIALS',
	'ANTIBIOTICS',
	'ANALGESICS',
	'ANTI ULCER',
	'ANTIHYPERTENSIVES',
	'ANTIDIABETICS',
	'ANTIHISTAMINES',
	'VITAMINS & SUPPLEMENTS',
	'IV FLUIDS',
	'ANTIRETROVIRALS',
	'ANTENATAL',
	'DRESSINGS & CONSUMABLES',
	'SURGICAL SUPPLIES',
	'LAB REAGENTS'
];
export const DOSAGE_FORMS = ['Tablet', 'Capsule', 'Suspension', 'Syrup', 'Injection', 'Infusion', 'Cream / Ointment', 'Eye / Ear drops', 'Suppository', 'Inhaler', 'Sachet', 'Consumable'];
export const STOCK_UNITS = ['Tablets', 'Capsules', 'Bottles', 'Vials', 'Ampoules', 'Bags', 'Tubes', 'Sachets', 'Packs', 'Pieces', 'Rolls'];
export const STOCK_LOCATIONS = ['Main Pharmacy', 'OPD Pharmacy', 'Emergency', 'Wards', 'Theatre', 'Laboratory'];

export const FREQUENCIES = {
	od: 'Once daily (OD)',
	bd: 'Twice daily (BD)',
	tds: 'Three times daily (TDS)',
	qds: 'Four times daily (QDS)',
	nocte: 'At night (Nocte)',
	stat: 'Immediately, once (STAT)',
	prn: 'When required (PRN)',
	weekly: 'Once weekly'
} as const;
/** Doses per day, used to suggest quantities. */
export const FREQ_PER_DAY: Record<string, number> = { od: 1, bd: 2, tds: 3, qds: 4, nocte: 1, stat: 1, prn: 1, weekly: 1 / 7 };
export const ROUTES = ['Oral (PO)', 'Intravenous (IV)', 'Intramuscular (IM)', 'Subcutaneous (SC)', 'Topical', 'Inhalation', 'Rectal (PR)', 'Sublingual', 'Ophthalmic', 'Vaginal (PV)'];

export const RX_STATUS = {
	pending: { label: 'Pending', tone: 'amber' },
	partially_dispensed: { label: 'Partially Dispensed', tone: 'sky' },
	dispensed: { label: 'Dispensed', tone: 'emerald' },
	cancelled: { label: 'Cancelled', tone: 'slate' }
} as const;

export const SERVICE_CATEGORIES = ['Consultation', 'Procedure', 'Bed & Ward', 'Nursing', 'Theatre', 'Imaging', 'Maternity', 'Dental', 'Physiotherapy', 'Other'];

/** Categories a bill line can carry; drives insurance cover rules. */
export const BILL_CATEGORIES = {
	consultation: 'Consultation',
	drugs: 'Drugs & Consumables',
	labs: 'Laboratory',
	imaging: 'Imaging',
	inpatient: 'Admission & Bed',
	procedure: 'Procedures',
	maternity: 'Maternity',
	other: 'Other'
} as const;
export type BillCategory = keyof typeof BILL_CATEGORIES;

export const BILL_STATUS = {
	open: { label: 'Open', tone: 'amber' },
	part_paid: { label: 'Part Paid', tone: 'sky' },
	paid: { label: 'Settled', tone: 'emerald' },
	void: { label: 'Void', tone: 'slate' }
} as const;

/* ------------------------------------------------------------------ */
/* NHIS / health insurance                                             */
/* ------------------------------------------------------------------ */

export const INSURER_TYPES = ['NHIA (Federal)', 'State Health Insurance Agency', 'Private HMO', 'Corporate Scheme', 'Community-based Scheme'];

export const NHIS_SCHEMES = [
	'Formal Sector Social Health Insurance Programme (FSSHIP)',
	'Informal Sector (Group Individual Family SHIP)',
	'Basic Health Care Provision Fund (BHCPF)',
	'Tertiary Institutions SHIP (TISHIP)',
	'Armed Forces / Uniformed Services',
	'Vulnerable Group (Mother & Child)',
	'State Contributory Scheme',
	'Private HMO Retail Plan',
	'Corporate Group Plan'
];

export const MEMBERSHIP = { principal: 'Principal', spouse: 'Spouse', child: 'Child', extra: 'Extra dependant' } as const;

export const ENROLMENT_STATUS = {
	active: { label: 'Active', tone: 'emerald' },
	pending: { label: 'Pending Activation', tone: 'amber' },
	suspended: { label: 'Suspended', tone: 'rose' },
	expired: { label: 'Expired', tone: 'slate' }
} as const;

export const PA_STATUS = {
	requested: { label: 'Requested', tone: 'amber' },
	approved: { label: 'Approved', tone: 'emerald' },
	denied: { label: 'Denied', tone: 'rose' },
	used: { label: 'Used', tone: 'sky' },
	expired: { label: 'Expired', tone: 'slate' }
} as const;

export const CLAIM_STATUS = {
	draft: { label: 'Draft', tone: 'slate' },
	submitted: { label: 'Submitted', tone: 'sky' },
	vetted: { label: 'Vetted', tone: 'violet' },
	queried: { label: 'Queried', tone: 'orange' },
	approved: { label: 'Approved', tone: 'teal' },
	part_paid: { label: 'Part Paid', tone: 'amber' },
	paid: { label: 'Paid', tone: 'emerald' },
	rejected: { label: 'Rejected', tone: 'rose' }
} as const;
export type ClaimStatus = keyof typeof CLAIM_STATUS;
/** What the NHIS desk may move a claim to from each state. */
export const CLAIM_NEXT: Record<ClaimStatus, ClaimStatus[]> = {
	draft: ['submitted'],
	submitted: ['vetted', 'queried', 'rejected'],
	vetted: ['approved', 'queried', 'rejected'],
	queried: ['submitted', 'rejected'],
	approved: ['part_paid', 'paid'],
	part_paid: ['paid'],
	paid: [],
	rejected: ['draft']
};

export const TASK_PRIORITY = {
	low: { label: 'Low', tone: 'slate' },
	normal: { label: 'Normal', tone: 'sky' },
	high: { label: 'High', tone: 'amber' },
	urgent: { label: 'Urgent', tone: 'rose' }
} as const;
export const TASK_STATUS = {
	todo: { label: 'To do', tone: 'slate' },
	in_progress: { label: 'In progress', tone: 'sky' },
	done: { label: 'Done', tone: 'emerald' },
	cancelled: { label: 'Cancelled', tone: 'rose' }
} as const;

export const SHIFT_TYPES = {
	morning: { label: 'Morning', hours: '07:00 – 14:00', tone: 'amber' },
	afternoon: { label: 'Afternoon', hours: '14:00 – 21:00', tone: 'sky' },
	night: { label: 'Night', hours: '21:00 – 07:00', tone: 'indigo' },
	on_call: { label: 'On call', hours: '24 hours', tone: 'violet' }
} as const;
export const SHIFT_STATUS = {
	scheduled: { label: 'Scheduled', tone: 'slate' },
	checked_in: { label: 'On duty', tone: 'emerald' },
	completed: { label: 'Completed', tone: 'sky' },
	absent: { label: 'Absent', tone: 'rose' }
} as const;

export const label = (map: Record<string, { label: string } | string>, k: string | undefined | null) => {
	if (!k) return '';
	const v = map[k];
	return typeof v === 'string' ? v : (v?.label ?? k.replace(/_/g, ' '));
};
export const tone = (map: Record<string, { tone: string }>, k: string | undefined | null) => (k && map[k]?.tone) || 'slate';
