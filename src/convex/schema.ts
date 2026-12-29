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
	v.literal('hospital_admin'),
	v.literal('doctor'),
	v.literal('nurse'),
	v.literal('pharmacist'),
	v.literal('nhis_officer'),
	v.literal('records_officer'),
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
	v.literal('billed_to_clinic'),
	v.literal('hospital_bill')
);

export const sourceV = v.union(
	v.literal('partner'),
	v.literal('manual_referral'),
	v.literal('walk_in'),
	v.literal('hospital')
);

export const payerV = v.union(v.literal('self'), v.literal('nhis'), v.literal('hmo'), v.literal('corporate'));

export const billCategoryV = v.union(
	v.literal('consultation'),
	v.literal('drugs'),
	v.literal('labs'),
	v.literal('imaging'),
	v.literal('inpatient'),
	v.literal('procedure'),
	v.literal('maternity'),
	v.literal('other')
);

export const visitStatusV = v.union(
	v.literal('waiting'),
	v.literal('triaged'),
	v.literal('in_consultation'),
	v.literal('awaiting_results'),
	v.literal('completed'),
	v.literal('admitted'),
	v.literal('cancelled')
);

export const vitalsV = v.object({
	bp: v.optional(v.string()),
	pulse: v.optional(v.string()),
	temp: v.optional(v.string()),
	respRate: v.optional(v.string()),
	spo2: v.optional(v.string()),
	weight: v.optional(v.string()),
	height: v.optional(v.string()),
	glucose: v.optional(v.string()),
	at: v.optional(v.number()),
	by: v.optional(v.string())
});

export const billLineV = v.object({
	description: v.string(),
	category: billCategoryV,
	quantity: v.number(),
	unitPrice: v.number(),
	amount: v.number(),
	covered: v.number(),
	patient: v.number(),
	ref: v.optional(v.string()),
	at: v.number()
});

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
		department: v.optional(v.string()),
		specialty: v.optional(v.string()),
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
		.index('by_user', ['userId'])
		.index('by_expires', ['expiresAt']),

	// Failed sign-ins per email address, for account lockout.
	signInThrottle: defineTable({
		email: v.string(),
		failures: v.number(),
		firstFailureAt: v.number(),
		lockedUntil: v.optional(v.number()),
		updatedAt: v.number()
	})
		.index('by_email', ['email'])
		.index('by_updated', ['updatedAt']),

	// Single-use password reset links. Only the SHA-256 hash of the token is stored.
	passwordResets: defineTable({
		userId: v.id('users'),
		tokenHash: v.string(),
		expiresAt: v.number(),
		usedAt: v.optional(v.number())
	})
		.index('by_token_hash', ['tokenHash'])
		.index('by_user', ['userId'])
		.index('by_expires', ['expiresAt']),

	// Second step of sign-in for accounts with 2FA: issued after a correct password.
	loginChallenges: defineTable({
		userId: v.id('users'),
		tokenHash: v.string(),
		expiresAt: v.number(),
		attempts: v.number(),
		userAgent: v.optional(v.string())
	})
		.index('by_token_hash', ['tokenHash'])
		.index('by_user', ['userId'])
		.index('by_expires', ['expiresAt']),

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
		/** A public discount on this test, set from the Admin console. `price` stays the list price. */
		discountType: v.optional(discountTypeV),
		discountValue: v.optional(v.number()),
		/** Last day (YYYY-MM-DD) the discount applies; open-ended when absent. */
		discountUntil: v.optional(v.string()),
		discountLabel: v.optional(v.string()),
		/** When the price or discount last changed: drives the sitemap's lastmod and "prices updated" notes. */
		priceUpdatedAt: v.optional(v.number()),
		turnaroundHours: v.number(),
		description: v.optional(v.string()),
		preparation: v.optional(v.string()),
		reportStyle: v.union(v.literal('parameters'), v.literal('narrative')),
		parameters: v.array(paramV),
		active: v.boolean()
	})
		.index('by_code', ['code'])
		.index('by_category', ['category']),

	/** Visits to the diagnostic centre. One side proposes a time, the other approves it. */
	labAppointments: defineTable({
		appointmentNo: v.string(),
		patientId: v.id('patients'),
		testIds: v.array(v.id('tests')),
		type: v.union(v.literal('sample_collection'), v.literal('imaging'), v.literal('consultation'), v.literal('result_review')),
		scheduledAt: v.number(),
		notes: v.optional(v.string()),
		status: v.union(v.literal('requested'), v.literal('confirmed'), v.literal('completed'), v.literal('cancelled'), v.literal('no_show')),
		/** Who proposed the current time; approval belongs to the other side. */
		proposedBy: v.union(v.literal('patient'), v.literal('lab')),
		cancelReason: v.optional(v.string()),
		/** Set by the reminder workflow so each appointment is reminded once. */
		remindedAt: v.optional(v.number()),
		history: v.array(v.object({ at: v.number(), by: v.string(), action: v.string(), note: v.optional(v.string()) })),
		createdBy: v.id('users')
	})
		.index('by_scheduled', ['scheduledAt'])
		.index('by_patient', ['patientId', 'scheduledAt'])
		.index('by_status', ['status', 'scheduledAt']),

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
		hospitalVisitId: v.optional(v.id('visits')),
		admissionId: v.optional(v.id('admissions')),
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
		.index('by_clinic_status', ['clinicId', 'status'])
		.index('by_status', ['status'])
		.index('by_source', ['source']),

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

	/**
	 * Pre-computed lifetime figures (revenue, top tests, per-clinic totals…). Recomputed at most every few
	 * minutes when someone opens a dashboard, so dashboards never re-read every order on every change.
	 */
	snapshots: defineTable({
		key: v.string(),
		data: v.any(),
		computedAt: v.number()
	}).index('by_key', ['key']),

	/** Fixed-window counters for public endpoints (see lib/rateLimit.ts). */
	rateLimits: defineTable({
		key: v.string(),
		windowStart: v.number(),
		count: v.number()
	}).index('by_key', ['key']),

	/** Ledger of automated workflow runs (cron or "Run now"), one row per run with per-step results. */
	workflowRuns: defineTable({
		workflow: v.string(),
		trigger: v.union(v.literal('schedule'), v.literal('manual')),
		triggeredBy: v.optional(v.id('users')),
		triggeredByName: v.string(),
		status: v.union(v.literal('queued'), v.literal('running'), v.literal('succeeded'), v.literal('partial'), v.literal('failed')),
		startedAt: v.number(),
		finishedAt: v.optional(v.number()),
		steps: v.array(
			v.object({
				name: v.string(),
				status: v.union(v.literal('pending'), v.literal('running'), v.literal('succeeded'), v.literal('failed')),
				startedAt: v.optional(v.number()),
				finishedAt: v.optional(v.number()),
				affected: v.optional(v.number()),
				detail: v.optional(v.string()),
				error: v.optional(v.string())
			})
		)
	})
		.index('by_started', ['startedAt'])
		.index('by_workflow', ['workflow', 'startedAt']),

	/** Browser push subscriptions for device alerts. Pushes carry no medical details. */
	pushSubscriptions: defineTable({
		userId: v.id('users'),
		endpoint: v.string(),
		userAgent: v.optional(v.string()),
		failures: v.number(),
		lastSentAt: v.optional(v.number())
	})
		.index('by_user', ['userId'])
		.index('by_endpoint', ['endpoint']),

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

	/* ================================================================ */
	/* GBridge General Hospital                                         */
	/* ================================================================ */

	hospitalServices: defineTable({
		code: v.string(),
		name: v.string(),
		category: v.string(),
		billCategory: billCategoryV,
		price: v.number(),
		nhisCovered: v.boolean(),
		nhisTariff: v.optional(v.number()),
		active: v.boolean()
	}).index('by_code', ['code']),

	wards: defineTable({
		name: v.string(),
		type: v.string(),
		floor: v.optional(v.string()),
		dailyRate: v.number(),
		nurseInCharge: v.optional(v.string()),
		active: v.boolean()
	}),

	beds: defineTable({
		wardId: v.id('wards'),
		label: v.string(),
		status: v.union(v.literal('available'), v.literal('occupied'), v.literal('cleaning'), v.literal('maintenance')),
		admissionId: v.optional(v.id('admissions'))
	}).index('by_ward', ['wardId']),

	appointments: defineTable({
		appointmentNo: v.string(),
		patientId: v.id('patients'),
		doctorId: v.optional(v.id('users')),
		doctorName: v.optional(v.string()),
		department: v.string(),
		type: v.string(),
		scheduledAt: v.number(),
		reason: v.optional(v.string()),
		status: v.union(
			v.literal('upcoming'),
			v.literal('ongoing'),
			v.literal('completed'),
			v.literal('no_show'),
			v.literal('cancelled'),
			v.literal('rescheduled')
		),
		previousAt: v.optional(v.number()),
		cancelReason: v.optional(v.string()),
		visitId: v.optional(v.id('visits')),
		createdBy: v.id('users')
	})
		.index('by_scheduled', ['scheduledAt'])
		.index('by_patient', ['patientId']),

	visits: defineTable({
		visitNo: v.string(),
		queueNo: v.number(),
		patientId: v.id('patients'),
		type: v.union(v.literal('new'), v.literal('follow_up'), v.literal('emergency'), v.literal('antenatal')),
		department: v.string(),
		doctorId: v.optional(v.id('users')),
		doctorName: v.optional(v.string()),
		appointmentId: v.optional(v.id('appointments')),
		payer: payerV,
		enrolmentId: v.optional(v.id('enrolments')),
		status: visitStatusV,
		vitals: v.optional(vitalsV),
		triageLevel: v.optional(v.union(v.literal('green'), v.literal('yellow'), v.literal('red'))),
		triagedByName: v.optional(v.string()),
		complaints: v.optional(v.string()),
		history: v.optional(v.string()),
		examination: v.optional(v.string()),
		diagnoses: v.optional(v.array(v.string())),
		plan: v.optional(v.string()),
		consultedAt: v.optional(v.number()),
		completedAt: v.optional(v.number()),
		createdBy: v.id('users'),
		createdByName: v.string()
	})
		.index('by_patient', ['patientId'])
		.index('by_status', ['status']),

	admissions: defineTable({
		admissionNo: v.string(),
		patientId: v.id('patients'),
		visitId: v.optional(v.id('visits')),
		wardId: v.id('wards'),
		bedId: v.id('beds'),
		doctorId: v.optional(v.id('users')),
		doctorName: v.string(),
		reason: v.string(),
		diagnosis: v.optional(v.string()),
		payer: payerV,
		enrolmentId: v.optional(v.id('enrolments')),
		paCode: v.optional(v.string()),
		status: v.union(v.literal('admitted'), v.literal('discharged'), v.literal('referred'), v.literal('deceased')),
		admittedAt: v.number(),
		dischargedAt: v.optional(v.number()),
		dischargeType: v.optional(v.string()),
		dischargeSummary: v.optional(v.string()),
		followUp: v.optional(v.string()),
		bedHistory: v.array(v.object({ at: v.number(), wardName: v.string(), bed: v.string(), by: v.string() })),
		createdBy: v.id('users')
	})
		.index('by_patient', ['patientId'])
		.index('by_status', ['status']),

	clinicalNotes: defineTable({
		patientId: v.id('patients'),
		visitId: v.optional(v.id('visits')),
		admissionId: v.optional(v.id('admissions')),
		kind: v.string(),
		body: v.string(),
		vitals: v.optional(vitalsV),
		authorId: v.id('users'),
		authorName: v.string(),
		authorRole: v.string()
	})
		.index('by_admission', ['admissionId'])
		.index('by_visit', ['visitId'])
		.index('by_patient', ['patientId']),

	drugs: defineTable({
		code: v.string(),
		name: v.string(),
		genericName: v.optional(v.string()),
		category: v.string(),
		kind: v.union(v.literal('medication'), v.literal('supply')),
		form: v.string(),
		unit: v.string(),
		unitPrice: v.number(),
		costPrice: v.number(),
		quantity: v.number(),
		reorderLevel: v.number(),
		location: v.string(),
		batchNo: v.optional(v.string()),
		expiryDate: v.optional(v.string()),
		lastRestockAt: v.optional(v.number()),
		nhisCovered: v.boolean(),
		active: v.boolean()
	}).index('by_code', ['code']),

	stockMovements: defineTable({
		drugId: v.id('drugs'),
		type: v.union(v.literal('restock'), v.literal('dispense'), v.literal('adjustment'), v.literal('transfer'), v.literal('expired')),
		quantity: v.number(),
		balance: v.number(),
		note: v.optional(v.string()),
		ref: v.optional(v.string()),
		byName: v.string()
	}).index('by_drug', ['drugId']),

	stockRequests: defineTable({
		requestNo: v.string(),
		department: v.string(),
		items: v.array(v.object({ drugId: v.id('drugs'), name: v.string(), quantity: v.number() })),
		status: v.union(v.literal('pending'), v.literal('fulfilled'), v.literal('rejected')),
		note: v.optional(v.string()),
		requestedByName: v.string(),
		decidedByName: v.optional(v.string()),
		decidedAt: v.optional(v.number())
	}).index('by_status', ['status']),

	prescriptions: defineTable({
		rxNo: v.string(),
		patientId: v.id('patients'),
		visitId: v.optional(v.id('visits')),
		admissionId: v.optional(v.id('admissions')),
		prescriberId: v.id('users'),
		prescriberName: v.string(),
		items: v.array(
			v.object({
				drugId: v.optional(v.id('drugs')),
				name: v.string(),
				dosage: v.string(),
				frequency: v.string(),
				route: v.string(),
				days: v.number(),
				quantity: v.number(),
				unitPrice: v.number(),
				dispensed: v.optional(v.number())
			})
		),
		notes: v.optional(v.string()),
		payer: payerV,
		enrolmentId: v.optional(v.id('enrolments')),
		total: v.number(),
		status: v.union(v.literal('pending'), v.literal('partially_dispensed'), v.literal('dispensed'), v.literal('cancelled')),
		dispensedAt: v.optional(v.number()),
		dispensedByName: v.optional(v.string())
	})
		.index('by_patient', ['patientId'])
		.index('by_status', ['status'])
		.index('by_visit', ['visitId'])
		.index('by_admission', ['admissionId']),

	hospitalBills: defineTable({
		billNo: v.string(),
		patientId: v.id('patients'),
		visitId: v.optional(v.id('visits')),
		admissionId: v.optional(v.id('admissions')),
		payer: payerV,
		enrolmentId: v.optional(v.id('enrolments')),
		lines: v.array(billLineV),
		subtotal: v.number(),
		coveredTotal: v.number(),
		patientTotal: v.number(),
		amountPaid: v.number(),
		status: v.union(v.literal('open'), v.literal('part_paid'), v.literal('paid'), v.literal('void')),
		claimId: v.optional(v.id('claims')),
		payments: v.array(
			v.object({ at: v.number(), amount: v.number(), method: v.string(), reference: v.string(), byName: v.string() })
		)
	})
		.index('by_patient', ['patientId'])
		.index('by_visit', ['visitId'])
		.index('by_admission', ['admissionId'])
		.index('by_status', ['status'])
		// Unclaimed insured bills: claimId unset, payer nhis or hmo.
		.index('by_claim_payer', ['claimId', 'payer']),

	tasks: defineTable({
		title: v.string(),
		description: v.optional(v.string()),
		assigneeId: v.optional(v.id('users')),
		assigneeName: v.optional(v.string()),
		department: v.optional(v.string()),
		priority: v.union(v.literal('low'), v.literal('normal'), v.literal('high'), v.literal('urgent')),
		dueAt: v.optional(v.number()),
		status: v.union(v.literal('todo'), v.literal('in_progress'), v.literal('done'), v.literal('cancelled')),
		patientId: v.optional(v.id('patients')),
		createdBy: v.id('users'),
		createdByName: v.string(),
		completedAt: v.optional(v.number())
	})
		.index('by_status', ['status'])
		.index('by_assignee', ['assigneeId']),

	shifts: defineTable({
		staffId: v.id('users'),
		staffName: v.string(),
		staffRole: v.string(),
		department: v.string(),
		date: v.string(),
		shift: v.union(v.literal('morning'), v.literal('afternoon'), v.literal('night'), v.literal('on_call')),
		status: v.union(v.literal('scheduled'), v.literal('checked_in'), v.literal('completed'), v.literal('absent')),
		checkInAt: v.optional(v.number()),
		checkOutAt: v.optional(v.number()),
		note: v.optional(v.string())
	})
		.index('by_date', ['date'])
		.index('by_staff', ['staffId']),

	/* ================================================================ */
	/* NHIS / health insurance                                          */
	/* ================================================================ */

	hmos: defineTable({
		code: v.string(),
		name: v.string(),
		type: v.string(),
		nhiaRegNo: v.optional(v.string()),
		email: v.optional(v.string()),
		phone: v.optional(v.string()),
		address: v.optional(v.string()),
		contactPerson: v.optional(v.string()),
		claimsEmail: v.optional(v.string()),
		paymentTermsDays: v.number(),
		active: v.boolean()
	}).index('by_code', ['code']),

	insurancePlans: defineTable({
		hmoId: v.id('hmos'),
		name: v.string(),
		scheme: v.string(),
		capitationRate: v.number(),
		drugCopayPercent: v.number(),
		consultationCopayPercent: v.number(),
		coverage: v.object({
			consultation: v.boolean(),
			drugs: v.boolean(),
			labs: v.boolean(),
			imaging: v.boolean(),
			inpatient: v.boolean(),
			procedure: v.boolean(),
			maternity: v.boolean()
		}),
		annualLimit: v.optional(v.number()),
		paRequiredAbove: v.number(),
		active: v.boolean()
	}).index('by_hmo', ['hmoId']),

	enrolments: defineTable({
		enroleeNo: v.string(),
		patientId: v.id('patients'),
		hmoId: v.id('hmos'),
		planId: v.id('insurancePlans'),
		membership: v.union(v.literal('principal'), v.literal('spouse'), v.literal('child'), v.literal('extra')),
		principalId: v.optional(v.id('enrolments')),
		employer: v.optional(v.string()),
		primaryFacility: v.string(),
		validFrom: v.string(),
		validTo: v.string(),
		status: v.union(v.literal('active'), v.literal('pending'), v.literal('suspended'), v.literal('expired')),
		lastVerifiedAt: v.optional(v.number()),
		lastVerifiedBy: v.optional(v.string()),
		createdBy: v.id('users')
	})
		.index('by_patient', ['patientId'])
		.index('by_enrolee', ['enroleeNo'])
		.index('by_hmo', ['hmoId'])
		.index('by_hmo_status', ['hmoId', 'status'])
		.index('by_status_valid_to', ['status', 'validTo'])
		.index('by_principal', ['principalId']),

	preauths: defineTable({
		paNo: v.string(),
		enrolmentId: v.id('enrolments'),
		patientId: v.id('patients'),
		hmoId: v.id('hmos'),
		visitId: v.optional(v.id('visits')),
		admissionId: v.optional(v.id('admissions')),
		service: v.string(),
		diagnosis: v.string(),
		estimatedCost: v.number(),
		justification: v.optional(v.string()),
		status: v.union(v.literal('requested'), v.literal('approved'), v.literal('denied'), v.literal('used'), v.literal('expired')),
		code: v.optional(v.string()),
		approvedAmount: v.optional(v.number()),
		decisionNote: v.optional(v.string()),
		validUntil: v.optional(v.number()),
		requestedByName: v.string(),
		decidedByName: v.optional(v.string()),
		decidedAt: v.optional(v.number())
	})
		.index('by_status', ['status'])
		.index('by_status_decided', ['status', 'decidedAt'])
		.index('by_enrolment', ['enrolmentId']),

	claims: defineTable({
		claimNo: v.string(),
		hmoId: v.id('hmos'),
		enrolmentId: v.id('enrolments'),
		patientId: v.id('patients'),
		billId: v.optional(v.id('hospitalBills')),
		visitId: v.optional(v.id('visits')),
		admissionId: v.optional(v.id('admissions')),
		paCode: v.optional(v.string()),
		diagnosis: v.optional(v.string()),
		lines: v.array(v.object({ description: v.string(), category: v.string(), quantity: v.number(), unitPrice: v.number(), amount: v.number() })),
		amount: v.number(),
		approvedAmount: v.optional(v.number()),
		paidAmount: v.number(),
		status: v.union(
			v.literal('draft'),
			v.literal('submitted'),
			v.literal('vetted'),
			v.literal('queried'),
			v.literal('approved'),
			v.literal('part_paid'),
			v.literal('paid'),
			v.literal('rejected')
		),
		serviceDate: v.number(),
		batch: v.string(),
		submittedAt: v.optional(v.number()),
		paidAt: v.optional(v.number()),
		history: v.array(v.object({ at: v.number(), status: v.string(), by: v.string(), note: v.optional(v.string()) }))
	})
		.index('by_status', ['status'])
		.index('by_hmo', ['hmoId'])
		.index('by_hmo_status', ['hmoId', 'status'])
		.index('by_enrolment', ['enrolmentId'])
		.index('by_paid_at', ['paidAt'])
		.index('by_bill', ['billId']),

	// Running count and value of claims per status, kept in step by every claim
	// write, so the NHIS dashboard does not read every claim ever made.
	claimStats: defineTable({ status: v.string(), count: v.number(), amount: v.number() }).index('by_status', ['status']),

	capitationPayments: defineTable({
		hmoId: v.id('hmos'),
		month: v.string(),
		enrolees: v.number(),
		expected: v.number(),
		received: v.number(),
		reference: v.optional(v.string()),
		receivedAt: v.number(),
		recordedByName: v.string()
	})
		.index('by_hmo', ['hmoId'])
		.index('by_month', ['month']),

	settings: defineTable({ key: v.string(), value: v.any() }).index('by_key', ['key'])
});
