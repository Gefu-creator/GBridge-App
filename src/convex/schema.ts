import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

/* ------------------------------------------------------------------ */
/* Shared validators                                                   */
/* ------------------------------------------------------------------ */

export const roleV = v.union(
	v.literal('super_admin'),
	v.literal('lab_admin'),
	v.literal('lab_scientist'),
	v.literal('pathologist'),
	v.literal('radiologist'),
	v.literal('receptionist'),
	v.literal('accountant'),
	v.literal('clinic_admin'),
	v.literal('clinic_staff'),
	v.literal('patient')
);

export const discountTypeV = v.union(v.literal('percent'), v.literal('amount'));

export const orderStatusV = v.union(
	v.literal('requested'),
	v.literal('confirmed'),
	v.literal('sample_collected'),
	v.literal('processing'),
	v.literal('awaiting_certification'),
	v.literal('certified'),
	v.literal('delivered'),
	v.literal('cancelled'),
	v.literal('rejected')
);

export const paymentStatusV = v.union(
	v.literal('unpaid'),
	v.literal('partial'),
	v.literal('paid'),
	v.literal('waived'),
	v.literal('billed_to_clinic')
);

export const sourceV = v.union(
	v.literal('partner'),
	v.literal('manual_referral'),
	v.literal('walk_in')
);

export const practitionerSnapshotV = v.object({
	practitionerId: v.optional(v.id('practitioners')),
	fullName: v.string(),
	role: v.string(),
	council: v.optional(v.string()),
	licenseNo: v.string(),
	phone: v.optional(v.string()),
	email: v.optional(v.string()),
	specialty: v.optional(v.string())
});

export const paramV = v.object({
	name: v.string(),
	unit: v.optional(v.string()),
	kind: v.union(v.literal('numeric'), v.literal('option'), v.literal('text')),
	refLow: v.optional(v.number()),
	refHigh: v.optional(v.number()),
	refText: v.optional(v.string()),
	options: v.optional(v.array(v.string())),
	normal: v.optional(v.string())
});

export const orderItemV = v.object({
	testId: v.id('tests'),
	code: v.string(),
	name: v.string(),
	category: v.string(),
	price: v.number(),
	discountType: v.optional(discountTypeV),
	discountValue: v.optional(v.number()),
	discountAmount: v.number(),
	discountSource: v.optional(v.string()),
	net: v.number()
});

export const resultValueV = v.object({
	name: v.string(),
	value: v.string(),
	unit: v.optional(v.string()),
	ref: v.optional(v.string()),
	flag: v.optional(v.string())
});

/* ------------------------------------------------------------------ */
/* Tables                                                              */
/* ------------------------------------------------------------------ */

export default defineSchema({
	users: defineTable({
		email: v.string(),
		name: v.string(),
		phone: v.optional(v.string()),
		role: roleV,
		title: v.optional(v.string()),
		council: v.optional(v.string()),
		licenseNo: v.optional(v.string()),
		passwordHash: v.string(),
		salt: v.string(),
		clinicId: v.optional(v.id('clinics')),
		patientId: v.optional(v.id('patients')),
		status: v.union(v.literal('active'), v.literal('suspended')),
		mustChangePassword: v.boolean(),
		lastLoginAt: v.optional(v.number()),
		createdBy: v.optional(v.id('users')),
		// Two-factor authentication (TOTP, RFC 6238). Secrets never leave the backend
		// except once, during setup, to the account owner.
		totpEnabled: v.optional(v.boolean()),
		totpSecret: v.optional(v.string()),
		totpPendingSecret: v.optional(v.string()),
		totpLastStep: v.optional(v.number()),
		recoveryCodes: v.optional(v.array(v.string())) // SHA-256 hashes, removed when used
	})
		.index('by_email', ['email'])
		.index('by_role', ['role'])
		.index('by_clinic', ['clinicId'])
		.index('by_patient', ['patientId']),

	sessions: defineTable({
		userId: v.id('users'),
		token: v.string(),
		expiresAt: v.number(),
		userAgent: v.optional(v.string())
	})
		.index('by_token', ['token'])
		.index('by_user', ['userId']),

	// Single-use password reset links. Only the SHA-256 hash of the token is stored.
	passwordResets: defineTable({
		userId: v.id('users'),
		tokenHash: v.string(),
		expiresAt: v.number(),
		usedAt: v.optional(v.number())
	})
		.index('by_token_hash', ['tokenHash'])
		.index('by_user', ['userId']),

	// Second step of sign-in for accounts with 2FA: issued after a correct password.
	loginChallenges: defineTable({
		userId: v.id('users'),
		tokenHash: v.string(),
		expiresAt: v.number(),
		attempts: v.number(),
		userAgent: v.optional(v.string())
	})
		.index('by_token_hash', ['tokenHash'])
		.index('by_user', ['userId']),

	counters: defineTable({ name: v.string(), value: v.number() }).index('by_name', ['name']),

	clinics: defineTable({
		code: v.string(),
		name: v.string(),
		facilityType: v.string(),
		ownership: v.optional(v.string()),
		registrationBody: v.string(),
		registrationNumber: v.string(),
		registrationExpiry: v.optional(v.string()),
		cacNumber: v.optional(v.string()),
		medicalDirector: v.string(),
		medicalDirectorLicense: v.string(),
		email: v.string(),
		phone: v.string(),
		whatsapp: v.optional(v.string()),
		address: v.string(),
		city: v.optional(v.string()),
		state: v.string(),
		lga: v.optional(v.string()),
		contactPerson: v.string(),
		contactPersonRole: v.optional(v.string()),
		contactPersonPhone: v.optional(v.string()),
		bedCapacity: v.optional(v.number()),
		billingMode: v.union(v.literal('patient_pays'), v.literal('clinic_postpaid')),
		tier: v.union(v.literal('standard'), v.literal('silver'), v.literal('gold'), v.literal('platinum')),
		status: v.union(
			v.literal('pending'),
			v.literal('active'),
			v.literal('suspended'),
			v.literal('rejected')
		),
		source: v.union(v.literal('onboarded'), v.literal('application')),
		notes: v.optional(v.string()),
		onboardedBy: v.optional(v.id('users')),
		approvedAt: v.optional(v.number())
	})
		.index('by_code', ['code'])
		.index('by_status', ['status'])
		.index('by_email', ['email']),

	practitioners: defineTable({
		clinicId: v.id('clinics'),
		fullName: v.string(),
		role: v.string(),
		council: v.string(),
		licenseNo: v.string(),
		specialty: v.optional(v.string()),
		phone: v.optional(v.string()),
		email: v.optional(v.string()),
		active: v.boolean()
	}).index('by_clinic', ['clinicId']),

	patients: defineTable({
		patientNo: v.string(),
		firstName: v.string(),
		lastName: v.string(),
		otherNames: v.optional(v.string()),
		gender: v.string(),
		dob: v.string(),
		phone: v.string(),
		whatsapp: v.optional(v.string()),
		email: v.optional(v.string()),
		address: v.optional(v.string()),
		state: v.optional(v.string()),
		occupation: v.optional(v.string()),
		maritalStatus: v.optional(v.string()),
		bloodGroup: v.optional(v.string()),
		genotype: v.optional(v.string()),
		allergies: v.optional(v.string()),
		chronicConditions: v.optional(v.string()),
		nokName: v.optional(v.string()),
		nokPhone: v.optional(v.string()),
		nokRelationship: v.optional(v.string()),
		source: sourceV,
		clinicId: v.optional(v.id('clinics')),
		referringFacility: v.optional(v.string()),
		consentToMessaging: v.boolean(),
		createdBy: v.optional(v.id('users')),
		searchText: v.string()
	})
		.index('by_patientNo', ['patientNo'])
		.index('by_clinic', ['clinicId'])
		.index('by_phone', ['phone'])
		.searchIndex('search', { searchField: 'searchText', filterFields: ['clinicId'] }),

	tests: defineTable({
		code: v.string(),
		name: v.string(),
		category: v.string(),
		department: v.string(),
		sampleType: v.string(),
		container: v.optional(v.string()),
		price: v.number(),
		turnaroundHours: v.number(),
		description: v.optional(v.string()),
		preparation: v.optional(v.string()),
		reportStyle: v.union(v.literal('parameters'), v.literal('narrative')),
		parameters: v.array(paramV),
		active: v.boolean()
	})
		.index('by_code', ['code'])
		.index('by_category', ['category']),

	discountRules: defineTable({
		clinicId: v.id('clinics'),
		scope: v.union(v.literal('all'), v.literal('category'), v.literal('test'), v.literal('order')),
		category: v.optional(v.string()),
		testId: v.optional(v.id('tests')),
		type: discountTypeV,
		value: v.number(),
		minSubtotal: v.optional(v.number()),
		minTests: v.optional(v.number()),
		validUntil: v.optional(v.string()),
		label: v.optional(v.string()),
		active: v.boolean(),
		createdBy: v.optional(v.id('users'))
	}).index('by_clinic', ['clinicId']),

	encounters: defineTable({
		patientId: v.id('patients'),
		orderId: v.optional(v.id('orders')),
		vitals: v.object({
			bp: v.optional(v.string()),
			pulse: v.optional(v.string()),
			temp: v.optional(v.string()),
			respRate: v.optional(v.string()),
			spo2: v.optional(v.string()),
			weight: v.optional(v.string()),
			height: v.optional(v.string())
		}),
		complaints: v.optional(v.string()),
		history: v.optional(v.string()),
		findings: v.optional(v.string()),
		provisionalDiagnosis: v.optional(v.string()),
		plan: v.optional(v.string()),
		attendedBy: v.id('users'),
		attendedByName: v.string()
	}).index('by_patient', ['patientId']),

	orders: defineTable({
		orderNo: v.string(),
		patientId: v.id('patients'),
		clinicId: v.optional(v.id('clinics')),
		source: sourceV,
		referringFacility: v.optional(v.string()),
		practitioner: v.optional(practitionerSnapshotV),
		priority: v.union(v.literal('routine'), v.literal('urgent'), v.literal('stat')),
		clinicalNotes: v.optional(v.string()),
		provisionalDiagnosis: v.optional(v.string()),
		items: v.array(orderItemV),
		subtotal: v.number(),
		itemDiscountTotal: v.number(),
		orderDiscountType: v.optional(discountTypeV),
		orderDiscountValue: v.optional(v.number()),
		orderDiscountAmount: v.number(),
		total: v.number(),
		amountPaid: v.number(),
		status: orderStatusV,
		paymentStatus: paymentStatusV,
		invoiceId: v.optional(v.id('invoices')),
		reportId: v.optional(v.id('reports')),
		sampleCollectedAt: v.optional(v.number()),
		sampleCollectedBy: v.optional(v.string()),
		sampleId: v.optional(v.string()),
		rejectionReason: v.optional(v.string()),
		createdBy: v.id('users'),
		createdByName: v.string(),
		timeline: v.array(
			v.object({ at: v.number(), status: v.string(), by: v.string(), note: v.optional(v.string()) })
		)
	})
		.index('by_orderNo', ['orderNo'])
		.index('by_patient', ['patientId'])
		.index('by_clinic', ['clinicId'])
		.index('by_status', ['status']),

	invoices: defineTable({
		invoiceNo: v.string(),
		orderId: v.id('orders'),
		patientId: v.id('patients'),
		clinicId: v.optional(v.id('clinics')),
		billTo: v.union(v.literal('patient'), v.literal('clinic')),
		subtotal: v.number(),
		discount: v.number(),
		total: v.number(),
		amountPaid: v.number(),
		status: v.union(
			v.literal('unpaid'),
			v.literal('partial'),
			v.literal('paid'),
			v.literal('void')
		),
		payToken: v.string(),
		dueDate: v.string(),
		paidAt: v.optional(v.number())
	})
		.index('by_order', ['orderId'])
		.index('by_token', ['payToken'])
		.index('by_patient', ['patientId'])
		.index('by_clinic', ['clinicId'])
		.index('by_status', ['status']),

	payments: defineTable({
		invoiceId: v.id('invoices'),
		orderId: v.id('orders'),
		amount: v.number(),
		method: v.string(),
		reference: v.string(),
		channel: v.union(v.literal('in_app'), v.literal('payment_link'), v.literal('front_desk')),
		status: v.union(v.literal('success'), v.literal('pending'), v.literal('failed')),
		recordedBy: v.optional(v.string()),
		gateway: v.optional(v.string())
	})
		.index('by_invoice', ['invoiceId'])
		.index('by_reference', ['reference']),

	results: defineTable({
		orderId: v.id('orders'),
		testId: v.id('tests'),
		testCode: v.string(),
		testName: v.string(),
		values: v.array(resultValueV),
		narrative: v.optional(v.string()),
		comment: v.optional(v.string()),
		method: v.optional(v.string()),
		enteredBy: v.string(),
		enteredAt: v.number()
	}).index('by_order', ['orderId']),

	reports: defineTable({
		reportNo: v.string(),
		orderId: v.id('orders'),
		patientId: v.id('patients'),
		clinicId: v.optional(v.id('clinics')),
		verificationCode: v.string(),
		summary: v.optional(v.string()),
		certifiedBy: v.object({
			userId: v.id('users'),
			name: v.string(),
			title: v.string(),
			council: v.optional(v.string()),
			licenseNo: v.string()
		}),
		certifiedAt: v.number(),
		deliveries: v.array(
			v.object({
				channel: v.string(),
				to: v.string(),
				at: v.number(),
				status: v.string()
			})
		)
	})
		.index('by_order', ['orderId'])
		.index('by_code', ['verificationCode'])
		.index('by_patient', ['patientId'])
		.index('by_clinic', ['clinicId']),

	notifications: defineTable({
		userId: v.id('users'),
		title: v.string(),
		body: v.string(),
		kind: v.string(),
		link: v.optional(v.string()),
		read: v.boolean()
	}).index('by_user_read', ['userId', 'read']),

	messages: defineTable({
		channel: v.union(v.literal('email'), v.literal('whatsapp')),
		to: v.string(),
		subject: v.optional(v.string()),
		body: v.string(),
		link: v.optional(v.string()),
		kind: v.string(),
		status: v.union(
			v.literal('queued'),
			v.literal('sent'),
			v.literal('simulated'),
			v.literal('failed')
		),
		error: v.optional(v.string()),
		orderId: v.optional(v.id('orders')),
		sentAt: v.optional(v.number())
	})
		.index('by_status', ['status'])
		.index('by_order', ['orderId']),

	auditLogs: defineTable({
		actorId: v.optional(v.id('users')),
		actorName: v.string(),
		action: v.string(),
		entity: v.string(),
		entityId: v.optional(v.string()),
		detail: v.optional(v.string())
	}).index('by_entity', ['entity']),

	settings: defineTable({ key: v.string(), value: v.any() }).index('by_key', ['key'])
});
