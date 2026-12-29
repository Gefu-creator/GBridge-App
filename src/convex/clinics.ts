import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { LAB_KEY, readSnapshot, type LabSnapshot } from './lib/snapshots';
import { ADMIN_ROLES, COUNCILS } from './lib/constants';
import { createAccount } from './lib/accounts';
import { rateLimit } from './lib/rateLimit';
import {
	audit,
	ids,
	isLab,
	notifyClinic,
	notifyLab,
	queueMessage,
	requireClinicUser,
	requireLab,
	requireRole,
	requireViewer,
	siteUrl
} from './lib/server';

const clinicFields = {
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
	bedCapacity: v.optional(v.number())
};

function validateClinic(d: { name: string; registrationNumber: string; medicalDirectorLicense: string; email: string; phone: string }) {
	if (d.name.trim().length < 3) throw new ConvexError('Enter the registered facility name.');
	if (d.registrationNumber.trim().length < 3)
		throw new ConvexError('The facility registration number is required.');
	if (d.medicalDirectorLicense.trim().length < 3)
		throw new ConvexError("The Medical Director's MDCN folio/licence number is required.");
	if (!/^\S+@\S+\.\S+$/.test(d.email)) throw new ConvexError('Enter a valid clinic email address.');
	if (d.phone.replace(/\D/g, '').length < 10) throw new ConvexError('Enter a valid clinic phone number.');
}

async function clinicStats(ctx: { db: any }, clinicId: Id<'clinics'>) {
	const orders: Doc<'orders'>[] = await ctx.db
		.query('orders')
		.withIndex('by_clinic', (q: any) => q.eq('clinicId', clinicId))
		.collect();
	const live = orders.filter((o) => o.status !== 'cancelled' && o.status !== 'rejected');
	return {
		orders: live.length,
		pending: live.filter((o) => !['certified', 'delivered'].includes(o.status)).length,
		completed: live.filter((o) => ['certified', 'delivered'].includes(o.status)).length,
		gross: live.reduce((s, o) => s + o.subtotal, 0),
		discounts: live.reduce((s, o) => s + o.itemDiscountTotal + o.orderDiscountAmount, 0),
		billed: live.reduce((s, o) => s + o.total, 0),
		paid: live.reduce((s, o) => s + o.amountPaid, 0),
		lastOrderAt: orders.reduce((m, o) => Math.max(m, o._creationTime), 0) || null
	};
}

/* ------------------------------------------------------------------ */
/* Lab-side clinic management                                          */
/* ------------------------------------------------------------------ */

export const list = query({
	args: { token: v.string(), status: v.optional(v.string()) },
	handler: async (ctx, { token, status }) => {
		await requireLab(ctx, token);
		const [clinics, snap] = await Promise.all([ctx.db.query('clinics').order('desc').take(500), readSnapshot<LabSnapshot>(ctx, LAB_KEY)]);
		const filtered = status ? clinics.filter((c) => c.status === status) : clinics;
		const empty = { orders: 0, pending: 0, completed: 0, gross: 0, discounts: 0, billed: 0, paid: 0, lastOrderAt: null };
		// Per-clinic totals come from the lab snapshot instead of reading every clinic's orders on every change.
		return Promise.all(
			filtered.map(async (c) => ({
				...c,
				stats: snap?.data.perClinic[c._id] ?? empty,
				rules: (
					await ctx.db
						.query('discountRules')
						.withIndex('by_clinic', (q) => q.eq('clinicId', c._id))
						.collect()
				).filter((r) => r.active).length
			}))
		);
	}
});

/** Lightweight list for dropdowns. */
export const options = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireLab(ctx, token);
		const clinics = await ctx.db
			.query('clinics')
			.withIndex('by_status', (q) => q.eq('status', 'active'))
			.collect();
		return clinics
			.map((c) => ({ _id: c._id, name: c.name, code: c.code, billingMode: c.billingMode, tier: c.tier }))
			.sort((a, b) => a.name.localeCompare(b.name));
	}
});

export const get = query({
	args: { token: v.string(), id: v.optional(v.id('clinics')) },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireViewer(ctx, token);
		const clinicId = isLab(viewer) ? id : viewer.clinicId;
		if (!clinicId) throw new ConvexError('Clinic not found.');
		const clinic = await ctx.db.get(clinicId);
		if (!clinic) throw new ConvexError('Clinic not found.');
		const [practitioners, users, rules] = await Promise.all([
			ctx.db.query('practitioners').withIndex('by_clinic', (q) => q.eq('clinicId', clinicId)).collect(),
			ctx.db.query('users').withIndex('by_clinic', (q) => q.eq('clinicId', clinicId)).collect(),
			ctx.db.query('discountRules').withIndex('by_clinic', (q) => q.eq('clinicId', clinicId)).collect()
		]);
		return {
			clinic,
			stats: await clinicStats(ctx, clinicId),
			practitioners,
			users: users.map((u) => ({
				_id: u._id,
				name: u.name,
				email: u.email,
				role: u.role,
				status: u.status,
				lastLoginAt: u.lastLoginAt
			})),
			rules
		};
	}
});

export const onboard = mutation({
	args: {
		token: v.string(),
		...clinicFields,
		billingMode: v.union(v.literal('patient_pays'), v.literal('clinic_postpaid')),
		tier: v.union(v.literal('standard'), v.literal('silver'), v.literal('gold'), v.literal('platinum')),
		notes: v.optional(v.string()),
		adminName: v.string(),
		adminEmail: v.string(),
		adminPhone: v.optional(v.string()),
		defaultDiscountType: v.optional(v.union(v.literal('percent'), v.literal('amount'))),
		defaultDiscountValue: v.optional(v.number()),
		sendCredentials: v.boolean()
	},
	handler: async (ctx, args) => {
		const viewer = await requireRole(ctx, args.token, ADMIN_ROLES.concat(['receptionist']));
		const {
			token: _t,
			adminName,
			adminEmail,
			adminPhone,
			defaultDiscountType,
			defaultDiscountValue,
			sendCredentials,
			...data
		} = args;
		validateClinic(data);
		const code = await ids.clinic(ctx);
		const clinicId = await ctx.db.insert('clinics', {
			...data,
			email: data.email.toLowerCase(),
			code,
			status: 'active',
			source: 'onboarded',
			onboardedBy: viewer._id,
			approvedAt: Date.now()
		});
		const account = await createAccount(ctx, {
			email: adminEmail,
			name: adminName,
			phone: adminPhone,
			role: 'clinic_admin',
			clinicId,
			createdBy: viewer._id
		});
		if (defaultDiscountType && defaultDiscountValue) {
			await ctx.db.insert('discountRules', {
				clinicId,
				scope: 'all',
				type: defaultDiscountType,
				value: defaultDiscountValue,
				label: 'Partner rate (all tests)',
				active: true,
				createdBy: viewer._id
			});
		}
		if (sendCredentials) await sendCredentialMessages(ctx, account, data.name, adminPhone ?? data.whatsapp);
		await audit(ctx, viewer, 'onboard_clinic', 'clinics', clinicId, `${code} ${data.name}`);
		return { clinicId, code, ...account };
	}
});

async function sendCredentialMessages(
	ctx: any,
	account: { email: string; password: string },
	orgName: string,
	whatsapp?: string
) {
	const body = `Welcome to the GBridge partner network, ${orgName}.\nYour dashboard login:\nEmail: ${account.email}\nTemporary password: ${account.password}\nYou will be asked to set a new password at first sign-in.`;
	await queueMessage(ctx, {
		channel: 'email',
		to: account.email,
		subject: 'Your GBridge Diagnostics dashboard access',
		body,
		link: `${siteUrl()}/login`,
		kind: 'credentials'
	});
	if (whatsapp)
		await queueMessage(ctx, {
			channel: 'whatsapp',
			to: whatsapp,
			subject: 'GBridge Diagnostics access',
			body,
			link: `${siteUrl()}/login`,
			kind: 'credentials'
		});
}

/** Public partner application from the landing page. */
export const apply = mutation({
	args: { ...clinicFields, message: v.optional(v.string()) },
	handler: async (ctx, { message, ...data }) => {
		validateClinic(data);
		if (Object.values(data).some((v) => typeof v === 'string' && v.length > 300) || (message?.length ?? 0) > 2000)
			throw new ConvexError('One of the fields is too long.');
		// Signed-out form: cap applications so it cannot be used to flood the lab or send mail to arbitrary addresses.
		await rateLimit(ctx, 'clinics.apply', 20, 60 * 60_000, 'We are receiving a lot of applications right now. Please try again in an hour.');
		const existing = await ctx.db
			.query('clinics')
			.withIndex('by_email', (q) => q.eq('email', data.email.toLowerCase()))
			.first();
		if (existing && existing.status !== 'rejected')
			throw new ConvexError('An application or partner account already exists for this email.');
		const code = await ids.clinic(ctx);
		const id = await ctx.db.insert('clinics', {
			...data,
			email: data.email.toLowerCase(),
			code,
			billingMode: 'patient_pays',
			tier: 'standard',
			status: 'pending',
			source: 'application',
			notes: message
		});
		await notifyLab(
			ctx,
			{
				title: 'New partner application',
				body: `${data.name} (${data.state}) applied to become a referral partner.`,
				kind: 'clinic',
				link: `/lab/clinics/${id}`
			},
			ADMIN_ROLES
		);
		await queueMessage(ctx, {
			channel: 'email',
			to: data.email,
			subject: 'We received your partnership application',
			body: `Thank you for applying to partner with GBridge Diagnostic Centers. Your reference is ${code}. Our partnerships team will verify your registration documents and contact you within 2 working days.`,
			kind: 'application'
		});
		await audit(ctx, null, 'partner_application', 'clinics', id, data.name);
		return { code };
	}
});

export const review = mutation({
	args: {
		token: v.string(),
		id: v.id('clinics'),
		decision: v.union(v.literal('approve'), v.literal('reject')),
		adminName: v.optional(v.string()),
		adminEmail: v.optional(v.string()),
		reason: v.optional(v.string())
	},
	handler: async (ctx, { token, id, decision, adminName, adminEmail, reason }) => {
		const viewer = await requireRole(ctx, token, ADMIN_ROLES);
		const clinic = await ctx.db.get(id);
		if (!clinic) throw new ConvexError('Clinic not found.');
		if (decision === 'reject') {
			await ctx.db.patch(id, { status: 'rejected', notes: reason ?? clinic.notes });
			await queueMessage(ctx, {
				channel: 'email',
				to: clinic.email,
				subject: 'Update on your partnership application',
				body: `We were unable to approve the application for ${clinic.name} at this time.${reason ? `\nReason: ${reason}` : ''}`,
				kind: 'application'
			});
			await audit(ctx, viewer, 'reject_clinic', 'clinics', id, reason);
			return null;
		}
		await ctx.db.patch(id, { status: 'active', approvedAt: Date.now(), onboardedBy: viewer._id });
		const account = await createAccount(ctx, {
			email: adminEmail || clinic.email,
			name: adminName || clinic.contactPerson,
			phone: clinic.contactPersonPhone ?? clinic.phone,
			role: 'clinic_admin',
			clinicId: id,
			createdBy: viewer._id
		});
		await sendCredentialMessages(ctx, account, clinic.name, clinic.whatsapp);
		await audit(ctx, viewer, 'approve_clinic', 'clinics', id);
		return account;
	}
});

export const update = mutation({
	args: {
		token: v.string(),
		id: v.optional(v.id('clinics')),
		...clinicFields,
		billingMode: v.optional(v.union(v.literal('patient_pays'), v.literal('clinic_postpaid'))),
		tier: v.optional(
			v.union(v.literal('standard'), v.literal('silver'), v.literal('gold'), v.literal('platinum'))
		),
		notes: v.optional(v.string())
	},
	handler: async (ctx, { token, id, billingMode, tier, notes, ...data }) => {
		const viewer = await requireViewer(ctx, token);
		let clinicId = id;
		if (isLab(viewer)) {
			if (!ADMIN_ROLES.includes(viewer.role as any) && viewer.role !== 'receptionist')
				throw new ConvexError('Only lab administrators can edit partner records.');
		} else {
			if (viewer.role !== 'clinic_admin' || !viewer.clinicId)
				throw new ConvexError('Only your clinic administrator can edit the clinic profile.');
			clinicId = viewer.clinicId;
		}
		if (!clinicId) throw new ConvexError('Clinic not found.');
		validateClinic(data);
		const patch: Partial<Doc<'clinics'>> = { ...data };
		if (isLab(viewer)) Object.assign(patch, { billingMode, tier, notes });
		for (const k of Object.keys(patch) as (keyof typeof patch)[]) if (patch[k] === undefined) delete patch[k];
		await ctx.db.patch(clinicId, patch);
		await audit(ctx, viewer, 'update_clinic', 'clinics', clinicId);
	}
});

export const setStatus = mutation({
	args: {
		token: v.string(),
		id: v.id('clinics'),
		status: v.union(v.literal('active'), v.literal('suspended'))
	},
	handler: async (ctx, { token, id, status }) => {
		const viewer = await requireRole(ctx, token, ADMIN_ROLES);
		await ctx.db.patch(id, { status });
		await notifyClinic(ctx, id, {
			title: status === 'active' ? 'Partner account reactivated' : 'Partner account suspended',
			body: status === 'active' ? 'Your clinic can now send test requests again.' : 'Contact GBridge partnerships for assistance.',
			kind: 'clinic'
		});
		await audit(ctx, viewer, `clinic_${status}`, 'clinics', id);
	}
});

/* ------------------------------------------------------------------ */
/* Clinic team (logins) and practitioners (doctors / nurses)          */
/* ------------------------------------------------------------------ */

export const addClinicUser = mutation({
	args: {
		token: v.string(),
		clinicId: v.optional(v.id('clinics')),
		name: v.string(),
		email: v.string(),
		phone: v.optional(v.string()),
		role: v.union(v.literal('clinic_admin'), v.literal('clinic_staff')),
		sendCredentials: v.boolean()
	},
	handler: async (ctx, { token, clinicId, sendCredentials, ...input }) => {
		const viewer = await requireViewer(ctx, token);
		let target = clinicId;
		if (!isLab(viewer)) {
			if (viewer.role !== 'clinic_admin') throw new ConvexError('Only clinic administrators can add team members.');
			target = viewer.clinicId;
		}
		if (!target) throw new ConvexError('Clinic not found.');
		const clinic = await ctx.db.get(target);
		const account = await createAccount(ctx, { ...input, clinicId: target, createdBy: viewer._id });
		if (sendCredentials) await sendCredentialMessages(ctx, account, clinic?.name ?? 'your clinic', input.phone);
		await audit(ctx, viewer, 'add_clinic_user', 'users', account.userId, input.email);
		return account;
	}
});

const practitionerFields = {
	fullName: v.string(),
	role: v.string(),
	council: v.string(),
	licenseNo: v.string(),
	specialty: v.optional(v.string()),
	phone: v.optional(v.string()),
	email: v.optional(v.string())
};

async function resolveClinicForWrite(ctx: any, token: string, clinicId?: Id<'clinics'>) {
	const viewer = await requireViewer(ctx, token);
	if (isLab(viewer)) {
		if (!clinicId) throw new ConvexError('Select a clinic.');
		return { viewer, clinicId };
	}
	if (!viewer.clinicId) throw new ConvexError('Your account is not linked to a clinic.');
	return { viewer, clinicId: viewer.clinicId as Id<'clinics'> };
}

export const practitioners = query({
	args: { token: v.string(), clinicId: v.optional(v.id('clinics')), includeInactive: v.optional(v.boolean()) },
	handler: async (ctx, { token, clinicId, includeInactive }) => {
		const viewer = await requireViewer(ctx, token);
		const target = isLab(viewer) ? clinicId : viewer.clinicId;
		if (!target) return [];
		const rows = await ctx.db
			.query('practitioners')
			.withIndex('by_clinic', (q) => q.eq('clinicId', target))
			.collect();
		return rows.filter((p) => includeInactive || p.active).sort((a, b) => a.fullName.localeCompare(b.fullName));
	}
});

export const savePractitioner = mutation({
	args: { token: v.string(), clinicId: v.optional(v.id('clinics')), id: v.optional(v.id('practitioners')), ...practitionerFields },
	handler: async (ctx, { token, clinicId, id, ...data }) => {
		const { viewer, clinicId: target } = await resolveClinicForWrite(ctx, token, clinicId);
		if (!(data.council in COUNCILS)) throw new ConvexError('Select the regulatory council.');
		if (data.licenseNo.trim().length < 3) throw new ConvexError('Enter the practising licence / folio number.');
		if (id) {
			const existing = await ctx.db.get(id);
			if (!existing || existing.clinicId !== target) throw new ConvexError('Practitioner not found.');
			await ctx.db.patch(id, data);
			await audit(ctx, viewer, 'update_practitioner', 'practitioners', id, data.fullName);
			return id;
		}
		const newId = await ctx.db.insert('practitioners', { ...data, clinicId: target, active: true });
		await audit(ctx, viewer, 'add_practitioner', 'practitioners', newId, data.fullName);
		return newId;
	}
});

export const setPractitionerActive = mutation({
	args: { token: v.string(), id: v.id('practitioners'), active: v.boolean() },
	handler: async (ctx, { token, id, active }) => {
		const viewer = await requireViewer(ctx, token);
		const p = await ctx.db.get(id);
		if (!p) throw new ConvexError('Practitioner not found.');
		if (!isLab(viewer) && viewer.clinicId !== p.clinicId) throw new ConvexError('Not allowed.');
		await ctx.db.patch(id, { active });
		await audit(ctx, viewer, active ? 'activate_practitioner' : 'deactivate_practitioner', 'practitioners', id);
	}
});

/** Clinic overview for the clinic dashboard. */
export const myOverview = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const viewer = await requireClinicUser(ctx, token);
		const clinic = await ctx.db.get(viewer.clinicId);
		const orders = await ctx.db
			.query('orders')
			.withIndex('by_clinic', (q) => q.eq('clinicId', viewer.clinicId))
			.order('desc')
			.collect();
		const patients = await ctx.db
			.query('patients')
			.withIndex('by_clinic', (q) => q.eq('clinicId', viewer.clinicId))
			.collect();
		const rules = (
			await ctx.db.query('discountRules').withIndex('by_clinic', (q) => q.eq('clinicId', viewer.clinicId)).collect()
		).filter((r) => r.active);
		const byStatus: Record<string, number> = {};
		for (const o of orders) byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
		const days = [...Array(14)].map((_, i) => {
			const d = new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10);
			return { day: d, count: orders.filter((o) => new Date(o._creationTime).toISOString().slice(0, 10) === d).length };
		});
		return {
			clinic,
			stats: await clinicStats(ctx, viewer.clinicId),
			patients: patients.length,
			byStatus,
			days,
			rules: rules.length,
			recent: await Promise.all(
				orders.slice(0, 6).map(async (o) => {
					const p = await ctx.db.get(o.patientId);
					return { ...o, patientName: p ? `${p.firstName} ${p.lastName}` : '—' };
				})
			)
		};
	}
});
