import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { createAccount } from './lib/accounts';
import {
	audit,
	canSeePatient,
	fullName,
	ids,
	isClinic,
	isHospital,
	isInternal,
	isLab,
	patientSearchText,
	queueMessage,
	requireLab,
	requireViewer,
	siteUrl
} from './lib/server';
import { sourceV } from './schema';

const patientFields = {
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
	consentToMessaging: v.boolean()
};

function validate(d: { firstName: string; lastName: string; dob: string; phone: string; email?: string }) {
	if (!d.firstName.trim() || !d.lastName.trim()) throw new ConvexError("Enter the patient's first and last name.");
	if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dob)) throw new ConvexError('Enter a valid date of birth.');
	if (d.dob > new Date().toISOString().slice(0, 10)) throw new ConvexError('Date of birth cannot be in the future.');
	if (d.phone.replace(/\D/g, '').length < 10) throw new ConvexError('Enter a valid phone number.');
	if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) throw new ConvexError('Enter a valid email address.');
}

async function decorate(ctx: any, p: Doc<'patients'>) {
	const clinic = p.clinicId ? await ctx.db.get(p.clinicId) : null;
	const orders: Doc<'orders'>[] = await ctx.db
		.query('orders')
		.withIndex('by_patient', (q: any) => q.eq('patientId', p._id))
		.collect();
	const portal = await ctx.db
		.query('users')
		.withIndex('by_patient', (q: any) => q.eq('patientId', p._id))
		.first();
	return {
		...p,
		name: fullName(p),
		clinicName: clinic?.name ?? p.referringFacility ?? null,
		orderCount: orders.length,
		lastVisit: orders.reduce((m, o) => Math.max(m, o._creationTime), 0) || p._creationTime,
		hasPortal: !!portal
	};
}

export const list = query({
	args: { token: v.string(), search: v.optional(v.string()), source: v.optional(v.string()), clinicId: v.optional(v.id('clinics')) },
	handler: async (ctx, { token, search, source, clinicId }) => {
		const viewer = await requireViewer(ctx, token);
		let scopeClinic: Id<'clinics'> | undefined = undefined;
		if (isClinic(viewer)) scopeClinic = viewer.clinicId;
		else if (!isInternal(viewer)) throw new ConvexError('Not allowed.');
		else scopeClinic = clinicId;

		let rows: Doc<'patients'>[];
		const term = search?.trim().toLowerCase();
		if (term) {
			rows = await ctx.db
				.query('patients')
				.withSearchIndex('search', (q) => {
					const s = q.search('searchText', term);
					return scopeClinic ? s.eq('clinicId', scopeClinic) : s;
				})
				.take(100);
		} else if (scopeClinic) {
			rows = await ctx.db
				.query('patients')
				.withIndex('by_clinic', (q) => q.eq('clinicId', scopeClinic))
				.order('desc')
				.take(500);
		} else {
			rows = await ctx.db.query('patients').order('desc').take(500);
		}
		if (source) rows = rows.filter((r) => r.source === source);
		return Promise.all(rows.map((r) => decorate(ctx, r)));
	}
});

/** Compact search for pickers. */
export const lookup = query({
	args: { token: v.string(), term: v.string() },
	handler: async (ctx, { token, term }) => {
		const viewer = await requireViewer(ctx, token);
		if (!isInternal(viewer) && !isClinic(viewer)) return [];
		const t = term.trim().toLowerCase();
		if (t.length < 2) return [];
		const rows = await ctx.db
			.query('patients')
			.withSearchIndex('search', (q) => {
				const s = q.search('searchText', t);
				return isClinic(viewer) ? s.eq('clinicId', viewer.clinicId) : s;
			})
			.take(12);
		return rows.map((p) => ({
			_id: p._id,
			patientNo: p.patientNo,
			name: fullName(p),
			gender: p.gender,
			dob: p.dob,
			phone: p.phone,
			email: p.email,
			whatsapp: p.whatsapp,
			clinicId: p.clinicId,
			source: p.source
		}));
	}
});

export const get = query({
	args: { token: v.string(), id: v.optional(v.id('patients')) },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireViewer(ctx, token);
		const patientId = viewer.role === 'patient' ? viewer.patientId : id;
		if (!patientId) throw new ConvexError('Patient not found.');
		const p = await ctx.db.get(patientId);
		if (!p || !canSeePatient(viewer, p)) throw new ConvexError('Patient not found.');
		const [orders, encounters, reports, invoices] = await Promise.all([
			ctx.db.query('orders').withIndex('by_patient', (q) => q.eq('patientId', p._id)).order('desc').collect(),
			ctx.db.query('encounters').withIndex('by_patient', (q) => q.eq('patientId', p._id)).order('desc').collect(),
			ctx.db.query('reports').withIndex('by_patient', (q) => q.eq('patientId', p._id)).order('desc').collect(),
			ctx.db.query('invoices').withIndex('by_patient', (q) => q.eq('patientId', p._id)).order('desc').collect()
		]);
		// Clinics only see their own referrals of this patient.
		const visibleOrders = isClinic(viewer)
			? orders.filter((o) => o.clinicId === viewer.clinicId)
			: !isLab(viewer) && isHospital(viewer)
				? orders.filter((o) => o.source === 'hospital')
				: orders;
		const orderIds = new Set(visibleOrders.map((o) => o._id));
		return {
			patient: await decorate(ctx, p),
			orders: visibleOrders,
			encounters: isInternal(viewer) || viewer.role === 'patient' ? encounters : [],
			reports: reports.filter((r) => orderIds.has(r.orderId)),
			invoices: invoices.filter((i) => orderIds.has(i.orderId))
		};
	}
});

export const create = mutation({
	args: {
		token: v.string(),
		...patientFields,
		source: v.optional(sourceV),
		clinicId: v.optional(v.id('clinics')),
		referringFacility: v.optional(v.string()),
		createPortalAccount: v.optional(v.boolean())
	},
	handler: async (ctx, { token, source, clinicId, referringFacility, createPortalAccount, ...data }) => {
		const viewer = await requireViewer(ctx, token);
		validate(data);
		let finalSource = source ?? 'walk_in';
		let finalClinic = clinicId;
		if (isClinic(viewer)) {
			finalSource = 'partner';
			finalClinic = viewer.clinicId;
		} else if (!isLab(viewer) && isHospital(viewer)) {
			finalSource = 'hospital';
			finalClinic = undefined;
		} else if (!isLab(viewer)) throw new ConvexError('Not allowed.');
		if (finalSource === 'partner' && !finalClinic) throw new ConvexError('Select the referring partner clinic.');
		if (finalSource === 'manual_referral' && !referringFacility?.trim())
			throw new ConvexError('Enter the name of the referring facility.');
		const email = data.email?.trim().toLowerCase() || undefined;
		const patientNo = await ids.patient(ctx);
		const doc = {
			...data,
			email,
			whatsapp: data.whatsapp || data.phone,
			patientNo,
			source: finalSource,
			clinicId: finalSource === 'partner' ? finalClinic : undefined,
			referringFacility: finalSource === 'manual_referral' ? referringFacility : undefined,
			createdBy: viewer._id
		};
		const id = await ctx.db.insert('patients', { ...doc, searchText: patientSearchText(doc) });
		await audit(ctx, viewer, 'register_patient', 'patients', id, patientNo);
		let account: { email: string; password: string } | null = null;
		if (createPortalAccount && email) {
			account = await createAccount(ctx, {
				email,
				name: `${data.firstName} ${data.lastName}`,
				phone: data.phone,
				role: 'patient',
				patientId: id,
				createdBy: viewer._id
			});
			await sendPatientCredentials(ctx, account, data.firstName, doc.whatsapp, data.consentToMessaging);
		}
		return { id, patientNo, account };
	}
});

async function sendPatientCredentials(
	ctx: any,
	account: { email: string; password: string },
	firstName: string,
	whatsapp: string | undefined,
	consent: boolean
) {
	const body = `Hello ${firstName}, your GBridge Diagnostics patient portal is ready.\nSign in to view results, invoices and download certified reports.\nEmail: ${account.email}\nTemporary password: ${account.password}`;
	await queueMessage(ctx, {
		channel: 'email',
		to: account.email,
		subject: 'Your GBridge patient portal access',
		body,
		link: `${siteUrl()}/login`,
		kind: 'credentials'
	});
	if (consent && whatsapp)
		await queueMessage(ctx, { channel: 'whatsapp', to: whatsapp, subject: 'GBridge patient portal', body, link: `${siteUrl()}/login`, kind: 'credentials' });
}

export const update = mutation({
	args: { token: v.string(), id: v.optional(v.id('patients')), ...patientFields },
	handler: async (ctx, { token, id, ...data }) => {
		const viewer = await requireViewer(ctx, token);
		const patientId = viewer.role === 'patient' ? viewer.patientId : id;
		if (!patientId) throw new ConvexError('Patient not found.');
		const p = await ctx.db.get(patientId);
		if (!p || !canSeePatient(viewer, p)) throw new ConvexError('Patient not found.');
		validate(data);
		const merged = { ...p, ...data, email: data.email?.trim().toLowerCase() || undefined };
		await ctx.db.patch(patientId, {
			...data,
			email: merged.email,
			searchText: patientSearchText(merged)
		});
		await audit(ctx, viewer, 'update_patient', 'patients', patientId);
	}
});

export const createPortalAccount = mutation({
	args: { token: v.string(), id: v.id('patients'), email: v.optional(v.string()) },
	handler: async (ctx, { token, id, email }) => {
		const viewer = await requireViewer(ctx, token);
		const p = await ctx.db.get(id);
		if (!p || !canSeePatient(viewer, p) || viewer.role === 'patient') throw new ConvexError('Not allowed.');
		const existing = await ctx.db.query('users').withIndex('by_patient', (q) => q.eq('patientId', id)).first();
		if (existing) throw new ConvexError('This patient already has portal access.');
		const loginEmail = (email ?? p.email)?.trim().toLowerCase();
		if (!loginEmail) throw new ConvexError("Add the patient's email address first.");
		if (!p.email) await ctx.db.patch(id, { email: loginEmail, searchText: patientSearchText({ ...p, email: loginEmail }) });
		const account = await createAccount(ctx, {
			email: loginEmail,
			name: `${p.firstName} ${p.lastName}`,
			phone: p.phone,
			role: 'patient',
			patientId: id,
			createdBy: viewer._id
		});
		await sendPatientCredentials(ctx, account, p.firstName, p.whatsapp, p.consentToMessaging);
		await audit(ctx, viewer, 'create_patient_portal', 'patients', id);
		return account;
	}
});

/* Walk-in consultations (vitals + clinical assessment) */
export const addEncounter = mutation({
	args: {
		token: v.string(),
		patientId: v.id('patients'),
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
		plan: v.optional(v.string())
	},
	handler: async (ctx, { token, ...data }) => {
		const viewer = await requireLab(ctx, token);
		const id = await ctx.db.insert('encounters', {
			...data,
			attendedBy: viewer._id,
			attendedByName: `${viewer.name}${viewer.title ? `, ${viewer.title}` : ''}`
		});
		await audit(ctx, viewer, 'record_encounter', 'encounters', id);
		return id;
	}
});
