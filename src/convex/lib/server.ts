import { ConvexError } from 'convex/values';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { internal } from '../_generated/api';
import { LAB_ROLES, CLINIC_ROLES, HOSPITAL_ROLES, TWO_FACTOR_ROLES, type Role } from './constants';

export type Ctx = QueryCtx | MutationCtx;
export type Viewer = Doc<'users'>;

/* ------------------------------------------------------------------ */
/* Crypto                                                              */
/* ------------------------------------------------------------------ */

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer | Uint8Array) {
	return Array.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
}

export function randomToken(bytes = 32) {
	const a = new Uint8Array(bytes);
	crypto.getRandomValues(a);
	return toHex(a);
}

export function randomCode(len = 8, alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') {
	const a = new Uint8Array(len);
	crypto.getRandomValues(a);
	return Array.from(a, (b) => alphabet[b % alphabet.length]).join('');
}

export function tempPassword() {
	return `GB-${randomCode(4)}-${randomCode(4, '23456789')}`;
}

export async function hashPassword(password: string, salt: string) {
	const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
		'deriveBits'
	]);
	const bits = await crypto.subtle.deriveBits(
		{ name: 'PBKDF2', salt: enc.encode(salt), iterations: 100_000, hash: 'SHA-256' },
		key,
		256
	);
	return toHex(bits);
}

export async function sha256Hex(value: string) {
	return toHex(await crypto.subtle.digest('SHA-256', enc.encode(value)));
}

export const PASSWORD_MIN = 8;
export function assertPasswordPolicy(password: string) {
	if (password.length < PASSWORD_MIN)
		throw new ConvexError(`Use at least ${PASSWORD_MIN} characters for your new password.`);
	if (!/[A-Za-z]/.test(password) || !/\d/.test(password))
		throw new ConvexError('Use a mix of letters and numbers in your new password.');
}

/** Strip credentials and 2FA secrets before a user document leaves the backend. */
export function publicUser<T extends Doc<'users'>>(u: T) {
	const {
		passwordHash: _h,
		salt: _s,
		totpSecret: _t,
		totpPendingSecret: _p,
		totpLastStep: _l,
		recoveryCodes,
		...safe
	} = u;
	return { ...safe, totpEnabled: !!u.totpEnabled, recoveryCodesLeft: recoveryCodes?.length ?? 0 };
}

/** Sign a user out everywhere (optionally keeping one session). */
export async function revokeSessions(ctx: MutationCtx, userId: Id<'users'>, keepToken?: string) {
	const sessions = await ctx.db
		.query('sessions')
		.withIndex('by_user', (q) => q.eq('userId', userId))
		.collect();
	for (const s of sessions) if (s.token !== keepToken) await ctx.db.delete(s._id);
}

export async function hmacSha512Hex(secret: string, payload: string) {
	const key = await crypto.subtle.importKey(
		'raw',
		enc.encode(secret),
		{ name: 'HMAC', hash: 'SHA-512' },
		false,
		['sign']
	);
	return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(payload)));
}

/** Compares two strings in time that does not depend on where they differ (for signatures). */
export function safeEqual(a: string, b: string) {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

/* ------------------------------------------------------------------ */
/* Session / authorization                                             */
/* ------------------------------------------------------------------ */

export async function getSessionUser(ctx: Ctx, token: string | undefined | null): Promise<Viewer | null> {
	if (!token) return null;
	const session = await ctx.db
		.query('sessions')
		.withIndex('by_token', (q) => q.eq('token', token))
		.unique();
	if (!session || session.expiresAt < Date.now()) return null;
	const user = await ctx.db.get(session.userId);
	if (!user || user.status !== 'active') return null;
	return user;
}

/** Is two-step sign-in compulsory for this user's role? */
export async function twoFactorRequired(ctx: Ctx, user: Viewer) {
	if (!TWO_FACTOR_ROLES.includes(user.role as Role)) return false;
	const row = await ctx.db.query('settings').withIndex('by_key', (q) => q.eq('key', 'security')).unique();
	return (row?.value as { requireTwoFactor?: boolean } | undefined)?.requireTwoFactor ?? DEFAULT_SETTINGS.security.requireTwoFactor;
}

export const needsTwoFactorSetup = async (ctx: Ctx, user: Viewer) => !user.totpEnabled && (await twoFactorRequired(ctx, user));

/** The signed-in user, or null if signed out or still due to set up two-step sign-in. */
export async function getViewer(ctx: Ctx, token: string | undefined | null): Promise<Viewer | null> {
	const user = await getSessionUser(ctx, token);
	return user && !(await needsTwoFactorSetup(ctx, user)) ? user : null;
}

/**
 * A signed-in account, even one that has not set up two-step sign-in yet. Only
 * for the functions needed to finish setting the account up.
 */
export async function requireAccount(ctx: Ctx, token: string | undefined | null): Promise<Viewer> {
	const user = await getSessionUser(ctx, token);
	if (!user) throw new ConvexError('Your session has expired. Please sign in again.');
	return user;
}

export async function requireViewer(ctx: Ctx, token: string | undefined | null): Promise<Viewer> {
	const viewer = await requireAccount(ctx, token);
	if (await needsTwoFactorSetup(ctx, viewer)) throw new ConvexError('Set up two-step sign-in to continue. Your role requires it.');
	return viewer;
}

export async function requireRole(ctx: Ctx, token: string | undefined | null, roles: Role[]) {
	const viewer = await requireViewer(ctx, token);
	if (!roles.includes(viewer.role as Role)) {
		throw new ConvexError('You do not have permission to perform this action.');
	}
	return viewer;
}

export const requireLab = (ctx: Ctx, token: string) => requireRole(ctx, token, LAB_ROLES);

export async function requireClinicUser(ctx: Ctx, token: string) {
	const viewer = await requireRole(ctx, token, CLINIC_ROLES);
	if (!viewer.clinicId) throw new ConvexError('Your account is not linked to a clinic.');
	return viewer as Viewer & { clinicId: Id<'clinics'> };
}

export const isLab = (v: Viewer) => LAB_ROLES.includes(v.role as Role);
export const isClinic = (v: Viewer) => CLINIC_ROLES.includes(v.role as Role);
/** Hospital workspace staff (super admins oversee it too). */
export const isHospital = (v: Viewer) => HOSPITAL_ROLES.includes(v.role as Role) || v.role === 'super_admin';
/** Enterprise staff who share the patient registry: lab and hospital. */
export const isInternal = (v: Viewer) => isLab(v) || isHospital(v);

/** Require a hospital workspace user, optionally limited to some roles. */
export async function requireHospital(ctx: Ctx, token: string, roles?: readonly string[]) {
	const viewer = await requireViewer(ctx, token);
	if (!isHospital(viewer)) throw new ConvexError('This is only available to GBridge General Hospital staff.');
	if (roles && !roles.includes(viewer.role))
		throw new ConvexError('Your role does not allow this action. Ask the Medical Director to assign it.');
	return viewer;
}

/** Can this viewer see this order? */
export function canSeeOrder(viewer: Viewer, order: Doc<'orders'>) {
	if (isLab(viewer)) return true;
	if (isHospital(viewer)) return order.source === 'hospital';
	if (isClinic(viewer)) return !!viewer.clinicId && order.clinicId === viewer.clinicId;
	if (viewer.role === 'patient') return !!viewer.patientId && order.patientId === viewer.patientId;
	return false;
}

export function canSeePatient(viewer: Viewer, patient: Doc<'patients'>) {
	if (isInternal(viewer)) return true;
	if (isClinic(viewer)) return !!viewer.clinicId && patient.clinicId === viewer.clinicId;
	if (viewer.role === 'patient') return viewer.patientId === patient._id;
	return false;
}

/* ------------------------------------------------------------------ */
/* Sequential identifiers                                              */
/* ------------------------------------------------------------------ */

export async function nextSeq(ctx: MutationCtx, name: string) {
	const row = await ctx.db
		.query('counters')
		.withIndex('by_name', (q) => q.eq('name', name))
		.unique();
	if (!row) {
		await ctx.db.insert('counters', { name, value: 1 });
		return 1;
	}
	await ctx.db.patch(row._id, { value: row.value + 1 });
	return row.value + 1;
}

const ymd = (d = new Date()) => d.toISOString().slice(0, 10).replace(/-/g, '');

export const ids = {
	clinic: async (ctx: MutationCtx) => `GBC-${String(await nextSeq(ctx, 'clinic')).padStart(5, '0')}`,
	patient: async (ctx: MutationCtx) =>
		`GBP-${new Date().getFullYear()}-${String(await nextSeq(ctx, 'patient')).padStart(6, '0')}`,
	order: async (ctx: MutationCtx) => {
		await nextSeq(ctx, 'order');
		return `LAB-ORD-${ymd()}-${randomCode(4, '0123456789ABCDEF')}`;
	},
	invoice: async (ctx: MutationCtx) =>
		`INV-${new Date().getFullYear()}-${String(await nextSeq(ctx, 'invoice')).padStart(6, '0')}`,
	report: async (ctx: MutationCtx) =>
		`RPT-${ymd()}-${String(await nextSeq(ctx, 'report')).padStart(5, '0')}`,
	/** Hospital identifiers share one pattern: PREFIX-YYYY-000123. */
	seq: async (ctx: MutationCtx, prefix: string, name: string, pad = 6) =>
		`${prefix}-${new Date().getFullYear()}-${String(await nextSeq(ctx, name)).padStart(pad, '0')}`
};

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export const DEFAULT_SETTINGS = {
	labProfile: {
		name: 'GBridge Diagnostic Centers',
		tagline: 'Precision diagnostics. Trusted results.',
		address: '12 Admiralty Way, Lekki Phase 1, Lagos',
		phone: '+234 800 000 0000',
		email: 'results@gbridgelab.com',
		whatsapp: '+234 800 000 0000',
		mlscnLicense: 'MLSCN/LAB/2026/0001',
		notificationEmail: 'operations@gbridgelab.com'
	},
	billing: {
		currency: 'NGN',
		invoiceDueDays: 3,
		requirePaymentBeforeProcessing: true,
		vatPercent: 0,
		bankName: 'Access Bank',
		accountName: 'GBridge Diagnostic Centers Ltd',
		accountNumber: '0000000000'
	},
	delivery: {
		autoDeliverOnCertify: true,
		sendWhatsapp: true,
		sendEmail: true
	},
	security: {
		requireTwoFactor: true
	}
};
export type Settings = typeof DEFAULT_SETTINGS;

export async function getSettings(ctx: Ctx): Promise<Settings> {
	const rows = await ctx.db.query('settings').collect();
	const out: Record<string, unknown> = structuredClone(DEFAULT_SETTINGS);
	for (const r of rows) out[r.key] = { ...(out[r.key] as object), ...(r.value as object) };
	return out as Settings;
}

/**
 * Demo data and pretend card payments exist for local development only. They
 * stay off unless the deployment sets DEMO_MODE=true, so a live system never
 * offers accounts with published passwords or free "payments".
 */
export const demoMode = () => process.env.DEMO_MODE === 'true';

export const siteUrl = () => (process.env.SITE_URL ?? 'http://localhost:5173').replace(/\/$/, '');

/* ------------------------------------------------------------------ */
/* Audit, notifications and outbound messaging                         */
/* ------------------------------------------------------------------ */

export async function audit(
	ctx: MutationCtx,
	actor: Viewer | null,
	action: string,
	entity: string,
	entityId?: string,
	detail?: string
) {
	await ctx.db.insert('auditLogs', {
		actorId: actor?._id,
		actorName: actor?.name ?? 'System',
		action,
		entity,
		entityId,
		detail
	});
}

type Note = { title: string; body: string; kind: string; link?: string };

async function notifyUsers(ctx: MutationCtx, users: Doc<'users'>[], note: Note) {
	const reached: Id<'users'>[] = [];
	for (const u of users) {
		if (u.status !== 'active') continue;
		await ctx.db.insert('notifications', { userId: u._id, read: false, ...note });
		reached.push(u._id);
	}
	// Device alerts (Web Push) only when VAPID keys are configured on the deployment.
	if (reached.length && process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT)
		await ctx.scheduler.runAfter(0, internal.push.deliver, { userIds: reached });
}

export async function notifyLab(ctx: MutationCtx, note: Note, roles: Role[] = LAB_ROLES) {
	const users: Doc<'users'>[] = [];
	for (const role of roles) {
		users.push(
			...(await ctx.db
				.query('users')
				.withIndex('by_role', (q) => q.eq('role', role))
				.collect())
		);
	}
	await notifyUsers(ctx, users, note);
}

export async function notifyClinic(ctx: MutationCtx, clinicId: Id<'clinics'> | undefined, note: Note) {
	if (!clinicId) return;
	const users = await ctx.db
		.query('users')
		.withIndex('by_clinic', (q) => q.eq('clinicId', clinicId))
		.collect();
	await notifyUsers(ctx, users, note);
}

export async function notifyPatient(ctx: MutationCtx, patientId: Id<'patients'>, note: Note) {
	const users = await ctx.db
		.query('users')
		.withIndex('by_patient', (q) => q.eq('patientId', patientId))
		.collect();
	await notifyUsers(ctx, users, note);
}

export async function queueMessage(
	ctx: MutationCtx,
	msg: {
		channel: 'email' | 'whatsapp';
		to: string | undefined | null;
		subject?: string;
		body: string;
		link?: string;
		kind: string;
		orderId?: Id<'orders'>;
	}
) {
	if (!msg.to) return null;
	const { to, ...rest } = msg;
	const id = await ctx.db.insert('messages', { ...rest, to, status: 'queued' });
	await ctx.scheduler.runAfter(0, internal.messaging.dispatch, { messageId: id });
	return id;
}

export const fullName = (p: Pick<Doc<'patients'>, 'firstName' | 'lastName' | 'otherNames'>) =>
	[p.firstName, p.otherNames, p.lastName].filter(Boolean).join(' ');

export const naira = (n: number) =>
	`₦${n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function patientSearchText(p: {
	firstName: string;
	lastName: string;
	otherNames?: string;
	patientNo: string;
	phone: string;
	email?: string;
}) {
	return [p.firstName, p.otherNames, p.lastName, p.patientNo, p.phone, p.email]
		.filter(Boolean)
		.join(' ')
		.toLowerCase();
}
