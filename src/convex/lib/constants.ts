/**
 * Shared, exclusive dropdown vocabularies used across every form in the
 * software (lab, clinic, patient portals). Keeping them in one place means
 * every clinic or person-in-charge picks from the same controlled lists.
 * This file is imported by both Convex functions and the SvelteKit UI.
 */

export const LAB_NAME = 'GBridge Diagnostic Centers';
export const LAB_SHORT = 'GBridge Lab';

export const ROLES = {
	super_admin: 'Super Administrator',
	lab_admin: 'Lab Manager',
	lab_scientist: 'Medical Laboratory Scientist',
	pathologist: 'Consultant Pathologist',
	radiologist: 'Consultant Radiologist',
	receptionist: 'Front Desk Officer',
	accountant: 'Accounts Officer',
	hospital_admin: 'Medical Director / Hospital Admin',
	doctor: 'Medical Officer (Doctor)',
	nurse: 'Nursing Officer',
	pharmacist: 'Pharmacist',
	nhis_officer: 'NHIS / HMO Desk Officer',
	records_officer: 'Health Records & Billing Officer',
	clinic_admin: 'Clinic Administrator',
	clinic_staff: 'Clinic Staff',
	patient: 'Patient'
} as const;
export type Role = keyof typeof ROLES;

export const LAB_ROLES: Role[] = [
	'super_admin',
	'lab_admin',
	'lab_scientist',
	'pathologist',
	'radiologist',
	'receptionist',
	'accountant'
];
export const CLINIC_ROLES: Role[] = ['clinic_admin', 'clinic_staff'];
export const HOSPITAL_ROLES: Role[] = ['hospital_admin', 'doctor', 'nurse', 'pharmacist', 'nhis_officer', 'records_officer'];
export const CERTIFIER_ROLES: Role[] = ['super_admin', 'lab_admin', 'lab_scientist', 'pathologist', 'radiologist'];
export const ADMIN_ROLES: Role[] = ['super_admin', 'lab_admin'];
/** Lab staff who can book, approve and close appointments at the diagnostic centre. */
export const LAB_BOOKING_ROLES: Role[] = ['super_admin', 'lab_admin', 'receptionist', 'lab_scientist', 'pathologist', 'radiologist'];

export const LAB_VISIT_TYPES = {
	sample_collection: { label: 'Sample collection', emoji: '🩸' },
	imaging: { label: 'Scan / imaging', emoji: '🩻' },
	consultation: { label: 'Pathologist consultation', emoji: '👩‍⚕️' },
	result_review: { label: 'Result review', emoji: '📄' }
} as const;

export const LAB_APPOINTMENT_STATUS = {
	requested: { label: 'Awaiting approval', tone: 'amber', emoji: '⏳' },
	confirmed: { label: 'Confirmed', tone: 'emerald', emoji: '✅' },
	completed: { label: 'Completed', tone: 'teal', emoji: '🎉' },
	cancelled: { label: 'Cancelled', tone: 'rose', emoji: '✖️' },
	no_show: { label: 'Missed', tone: 'slate', emoji: '🚫' }
} as const;
/**
 * Roles that must use two-step sign-in (unless a super admin turns the rule
 * off): administrators, anyone who certifies results, the Medical Director and
 * the NHIS desk.
 */
export const TWO_FACTOR_ROLES: Role[] = ['super_admin', 'lab_admin', 'lab_scientist', 'pathologist', 'radiologist', 'hospital_admin', 'nhis_officer'];

export const ORDER_STATUS = {
	requested: { label: 'Requested', tone: 'amber' },
	confirmed: { label: 'Confirmed', tone: 'sky' },
	sample_collected: { label: 'Sample Collected', tone: 'cyan' },
	processing: { label: 'Processing', tone: 'green' },
	awaiting_certification: { label: 'Awaiting Certification', tone: 'orange' },
	certified: { label: 'Certified', tone: 'teal' },
	delivered: { label: 'Delivered', tone: 'emerald' },
	cancelled: { label: 'Cancelled', tone: 'slate' },
	rejected: { label: 'Rejected', tone: 'rose' }
} as const;
export type OrderStatus = keyof typeof ORDER_STATUS;
export const ORDER_FLOW: OrderStatus[] = [
	'requested',
	'confirmed',
	'sample_collected',
	'processing',
	'awaiting_certification',
	'certified',
	'delivered'
];

export const PAYMENT_STATUS = {
	unpaid: { label: 'Unpaid', tone: 'rose' },
	partial: { label: 'Partially Paid', tone: 'amber' },
	paid: { label: 'Paid', tone: 'emerald' },
	waived: { label: 'Waived', tone: 'slate' },
	billed_to_clinic: { label: 'Billed to Clinic', tone: 'sky' },
	hospital_bill: { label: 'On Hospital Bill', tone: 'green' }
} as const;

export const SOURCES = {
	partner: 'Partner Clinic Referral',
	manual_referral: 'Manual Referral (Non-partner)',
	walk_in: 'Walk-in / Self-referred',
	hospital: 'GBridge General Hospital'
} as const;

export const PRIORITIES = {
	routine: 'Routine',
	urgent: 'Urgent',
	stat: 'STAT (Emergency)'
} as const;

export const GENDERS = ['Female', 'Male', 'Intersex', 'Prefer not to say'];
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];
export const GENOTYPES = ['AA', 'AS', 'AC', 'SS', 'SC', 'CC', 'Unknown'];
export const MARITAL_STATUS = ['Single', 'Married', 'Divorced', 'Widowed', 'Separated'];
export const RELATIONSHIPS = ['Spouse', 'Parent', 'Child', 'Sibling', 'Guardian', 'Relative', 'Friend', 'Employer', 'Other'];

export const PRACTITIONER_ROLES = [
	'Medical Doctor',
	'Consultant Physician',
	'Resident Doctor',
	'House Officer',
	'Registered Nurse',
	'Registered Midwife',
	'Nurse Practitioner',
	'Community Health Officer',
	'Pharmacist',
	'Dentist',
	'Physiotherapist'
];

export const COUNCILS = {
	MDCN: 'Medical and Dental Council of Nigeria',
	NMCN: 'Nursing and Midwifery Council of Nigeria',
	MLSCN: 'Medical Laboratory Science Council of Nigeria',
	PCN: 'Pharmacy Council of Nigeria',
	RRBN: 'Radiographers Registration Board of Nigeria',
	CHPRBN: 'Community Health Practitioners Registration Board',
	MRTB: 'Medical Rehabilitation Therapists Board'
} as const;

export const SPECIALTIES = [
	'General Practice',
	'Family Medicine',
	'Internal Medicine',
	'Obstetrics & Gynaecology',
	'Paediatrics',
	'Surgery',
	'Cardiology',
	'Endocrinology',
	'Nephrology',
	'Haematology',
	'Infectious Diseases',
	'Urology',
	'Oncology',
	'Dermatology',
	'Psychiatry',
	'Emergency Medicine',
	'Public Health',
	'Nursing'
];

export const FACILITY_TYPES = [
	'Primary Health Centre',
	'Private Clinic',
	'Hospital (General)',
	'Specialist Hospital',
	'Maternity Home',
	'Teaching Hospital',
	'Federal Medical Centre',
	'Diagnostic Centre',
	'Corporate / HMO Clinic',
	'Pharmacy / Telehealth'
];

export const OWNERSHIP = ['Private', 'Government (Federal)', 'Government (State)', 'Government (LGA)', 'Faith-based', 'NGO / Mission', 'Corporate'];

export const REGISTRATION_BODIES = [
	'State Ministry of Health (HEFAMAA / Health Facility Monitoring Agency)',
	'Medical and Dental Council of Nigeria (MDCN)',
	'Federal Ministry of Health',
	'Primary Health Care Development Agency',
	'Nursing and Midwifery Council of Nigeria (NMCN)',
	'Other Statutory Body'
];

export const CLINIC_TIERS = {
	standard: 'Standard Partner',
	silver: 'Silver Partner',
	gold: 'Gold Partner',
	platinum: 'Platinum Partner'
} as const;

export const BILLING_MODES = {
	patient_pays: 'Patient pays GBridge directly',
	clinic_postpaid: 'Clinic billed (post-paid account)'
} as const;

export const PAYMENT_METHODS = ['Cash', 'POS / Card', 'Bank Transfer', 'USSD', 'HMO / Insurance', 'Paystack (Online)', 'Waiver'];

export const SAMPLE_TYPES = [
	'Whole Blood (EDTA)',
	'Serum',
	'Plasma (Fluoride)',
	'Plasma (Citrate)',
	'Urine',
	'Stool',
	'Semen',
	'Swab',
	'Sputum',
	'CSF',
	'High Vaginal Swab',
	'Imaging (No sample)',
	'Tissue'
];

export const DEPARTMENTS = [
	'Haematology',
	'Clinical Chemistry',
	'Microbiology',
	'Serology & Immunology',
	'Endocrinology',
	'Parasitology',
	'Molecular Diagnostics',
	'Histopathology',
	'Radiology & Imaging',
	'Cardiology'
];

export const TEST_CATEGORIES = [
	'Haematology',
	'Clinical Chemistry',
	'Microbiology',
	'Serology',
	'Hormones & Fertility',
	'Parasitology',
	'Urinalysis',
	'Molecular / PCR',
	'Imaging & Radiology',
	'Cardiac',
	'Wellness Packages'
];

export const NIGERIAN_STATES = [
	'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno', 'Cross River', 'Delta',
	'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'FCT - Abuja', 'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina',
	'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers',
	'Sokoto', 'Taraba', 'Yobe', 'Zamfara'
];

export const COMMON_COMPLAINTS = [
	'Fever',
	'Headache',
	'Body weakness',
	'Abdominal pain',
	'Cough',
	'Vomiting',
	'Diarrhoea',
	'Painful urination',
	'Chest pain',
	'Dizziness',
	'Joint pains',
	'Routine check-up',
	'Pre-employment screening',
	'Antenatal screening',
	'Fertility evaluation'
];

export const PROVISIONAL_DIAGNOSES = [
	'Malaria',
	'Typhoid / Enteric fever',
	'Urinary tract infection',
	'Upper respiratory tract infection',
	'Hypertension',
	'Diabetes mellitus',
	'Anaemia',
	'Peptic ulcer disease',
	'Sickle cell disease',
	'Pregnancy (confirmation)',
	'Hepatitis (query)',
	'Renal impairment (query)',
	'Thyroid disorder (query)',
	'Sexually transmitted infection',
	'Routine / Wellness screening'
];
