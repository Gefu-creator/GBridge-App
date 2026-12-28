export type PatientInput = {
	firstName: string;
	lastName: string;
	otherNames?: string;
	gender: string;
	dob: string;
	phone: string;
	whatsapp?: string;
	email?: string;
	address?: string;
	state?: string;
	occupation?: string;
	maritalStatus?: string;
	bloodGroup?: string;
	genotype?: string;
	allergies?: string;
	chronicConditions?: string;
	nokName?: string;
	nokPhone?: string;
	nokRelationship?: string;
	consentToMessaging: boolean;
};

export function blankPatient(): PatientInput {
	return {
		firstName: '', lastName: '', otherNames: '', gender: '', dob: '', phone: '', whatsapp: '', email: '', address: '', state: '',
		occupation: '', maritalStatus: '', bloodGroup: '', genotype: '', allergies: '', chronicConditions: '', nokName: '', nokPhone: '',
		nokRelationship: '', consentToMessaging: true
	};
}

/** Convert empty strings to undefined so Convex optional validators accept them. */
export function compact<T extends Record<string, unknown>>(obj: T): T {
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(obj)) {
		if (v === '' || v === null || v === undefined) continue;
		out[k] = typeof v === 'string' ? v.trim() : v;
	}
	return out as T;
}

export function pickPatient(p: Record<string, any>): PatientInput {
	const b = blankPatient();
	for (const k of Object.keys(b) as (keyof PatientInput)[]) if (p[k] !== undefined) (b as any)[k] = p[k];
	return b;
}

export type ClinicInput = {
	name: string; facilityType: string; ownership: string; registrationBody: string; registrationNumber: string; registrationExpiry: string;
	cacNumber: string; medicalDirector: string; medicalDirectorLicense: string; email: string; phone: string; whatsapp: string; address: string;
	city: string; state: string; lga: string; contactPerson: string; contactPersonRole: string; contactPersonPhone: string; bedCapacity: string;
	billingMode: 'patient_pays' | 'clinic_postpaid'; tier: 'standard' | 'silver' | 'gold' | 'platinum'; notes: string;
	adminName: string; adminEmail: string; adminPhone: string; defaultDiscountType: 'percent' | 'amount'; defaultDiscountValue: string; sendCredentials: boolean; message: string;
};


export function blankClinic(): ClinicInput {
	return {
		name: '', facilityType: '', ownership: '', registrationBody: '', registrationNumber: '', registrationExpiry: '', cacNumber: '',
		medicalDirector: '', medicalDirectorLicense: '', email: '', phone: '', whatsapp: '', address: '', city: '', state: '', lga: '',
		contactPerson: '', contactPersonRole: '', contactPersonPhone: '', bedCapacity: '', billingMode: 'patient_pays', tier: 'standard',
		notes: '', adminName: '', adminEmail: '', adminPhone: '', defaultDiscountType: 'percent', defaultDiscountValue: '', sendCredentials: true, message: ''
	};
}

/** Fields accepted by clinics.onboard / apply / update. */
export function clinicCore(v: ClinicInput) {
	return compact({
		name: v.name, facilityType: v.facilityType, ownership: v.ownership, registrationBody: v.registrationBody,
		registrationNumber: v.registrationNumber, registrationExpiry: v.registrationExpiry, cacNumber: v.cacNumber,
		medicalDirector: v.medicalDirector, medicalDirectorLicense: v.medicalDirectorLicense, email: v.email, phone: v.phone,
		whatsapp: v.whatsapp, address: v.address, city: v.city, state: v.state, lga: v.lga, contactPerson: v.contactPerson,
		contactPersonRole: v.contactPersonRole, contactPersonPhone: v.contactPersonPhone,
		bedCapacity: v.bedCapacity ? Number(v.bedCapacity) : undefined
	}) as {
		name: string; facilityType: string; registrationBody: string; registrationNumber: string; medicalDirector: string;
		medicalDirectorLicense: string; email: string; phone: string; address: string; state: string; contactPerson: string;
		ownership?: string; registrationExpiry?: string; cacNumber?: string; whatsapp?: string; city?: string; lga?: string;
		contactPersonRole?: string; contactPersonPhone?: string; bedCapacity?: number;
	};
}
