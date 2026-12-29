import { ConvexError, v } from 'convex/values';
import { mutation, query } from '../_generated/server';
import type { Doc } from '../_generated/dataModel';
import { HOSPITAL_ROLES, ROLES, type Role } from '../lib/constants';
import { H_ADMIN, HOSPITAL_DEPARTMENTS, HOSPITAL_NAME } from '../lib/hospital';
import { createAccount } from '../lib/accounts';
import { audit, publicUser, queueMessage, requireHospital, siteUrl } from '../lib/server';
import { patientBrief } from '../lib/hospitalServer';
import { clearFailures, lockedUntil } from '../lib/signInThrottle';
import { liveEnrolments, outstandingClaims, owed } from '../lib/hospitalStats';

const startOfDay = (t = Date.now()) => {
	const d = new Date(t);
	d.setHours(0, 0, 0, 0);
	return d.getTime();
};

/** Hospital staff for dropdowns (doctors, nurses, assignees). */
export const staff = query({
	args: { token: v.string(), role: v.optional(v.string()) },
	handler: async (ctx, { token, role }) => {
		await requireHospital(ctx, token);
		const roles = role ? [role] : HOSPITAL_ROLES;
		const out: Doc<'users'>[] = [];
		for (const r of roles) out.push(...(await ctx.db.query('users').withIndex('by_role', (q) => q.eq('role', r as Role)).collect()));
		return out
			.filter((u) => u.status === 'active')
			.map((u) => ({ _id: u._id, name: u.name, role: u.role, roleLabel: ROLES[u.role as Role], department: u.department, title: u.title, licenseNo: u.licenseNo, council: u.council, specialty: u.specialty }))
			.sort((a, b) => a.name.localeCompare(b.name));
	}
});

/** Full staff directory with account status, for Org Mgt. */
export const directory = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireHospital(ctx, token);
		const out: Doc<'users'>[] = [];
		for (const r of HOSPITAL_ROLES) out.push(...(await ctx.db.query('users').withIndex('by_role', (q) => q.eq('role', r)).collect()));
		const today = new Date().toISOString().slice(0, 10);
		const shifts = await ctx.db.query('shifts').withIndex('by_date', (q) => q.eq('date', today)).collect();
		const rows = await Promise.all(
			out.map(async (u) => ({
				...publicUser(u),
				lockedUntil: await lockedUntil(ctx, u.email),
				onDuty: shifts.find((s) => s.staffId === u._id && s.status === 'checked_in')?.shift ?? null
			}))
		);
		return rows.sort((a, b) => a.name.localeCompare(b.name));
	}
});

export const createStaff = mutation({
	args: {
		token: v.string(),
		name: v.string(),
		email: v.string(),
		phone: v.optional(v.string()),
		role: v.string(),
		department: v.string(),
		title: v.optional(v.string()),
		council: v.optional(v.string()),
		licenseNo: v.optional(v.string()),
		specialty: v.optional(v.string()),
		sendCredentials: v.boolean()
	},
	handler: async (ctx, { token, sendCredentials, role, ...input }) => {
		const viewer = await requireHospital(ctx, token, H_ADMIN);
		if (!HOSPITAL_ROLES.includes(role as Role)) throw new ConvexError('Choose a hospital role.');
		if (['doctor', 'nurse', 'pharmacist'].includes(role) && !input.licenseNo?.trim())
			throw new ConvexError('Enter the practising licence number for clinical staff.');
		const acct = await createAccount(ctx, { ...input, role: role as Role, createdBy: viewer._id });
		if (sendCredentials)
			await queueMessage(ctx, {
				channel: 'email',
				to: acct.email,
				subject: `Your ${HOSPITAL_NAME} staff account`,
				body: `Hello ${input.name},\n\nAn account has been created for you as ${ROLES[role as Role]} (${input.department}).\n\nSign in: ${siteUrl()}/login\nEmail: ${acct.email}\nTemporary password: ${acct.password}\n\nYou will be asked to choose a new password the first time you sign in.`,
				kind: 'credentials'
			});
		await audit(ctx, viewer, 'create_staff', 'users', acct.userId, `${input.name} · ${role}`);
		return { email: acct.email, password: acct.password };
	}
});

export const updateStaff = mutation({
	args: {
		token: v.string(),
		id: v.id('users'),
		department: v.optional(v.string()),
		title: v.optional(v.string()),
		specialty: v.optional(v.string()),
		status: v.optional(v.union(v.literal('active'), v.literal('suspended')))
	},
	handler: async (ctx, { token, id, ...patch }) => {
		const viewer = await requireHospital(ctx, token, H_ADMIN);
		const u = await ctx.db.get(id);
		if (!u || !HOSPITAL_ROLES.includes(u.role as Role)) throw new ConvexError('Staff member not found.');
		if (u._id === viewer._id && patch.status === 'suspended') throw new ConvexError('You cannot suspend your own account.');
		await ctx.db.patch(id, Object.fromEntries(Object.entries(patch).filter(([, val]) => val !== undefined)));
		await audit(ctx, viewer, 'update_staff', 'users', id, JSON.stringify(patch));
	}
});

/** Lift a sign-in lock early for a hospital staff member. */
export const unlockStaff = mutation({
	args: { token: v.string(), id: v.id('users') },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireHospital(ctx, token, H_ADMIN);
		const u = await ctx.db.get(id);
		if (!u || !HOSPITAL_ROLES.includes(u.role as Role)) throw new ConvexError('Staff member not found.');
		await clearFailures(ctx, u.email);
		await audit(ctx, viewer, 'unlock_sign_in', 'users', id);
	}
});

export const departments = query({ args: {}, handler: () => HOSPITAL_DEPARTMENTS });

/** Hospital dashboard KPIs and charts. */
export const overview = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireHospital(ctx, token);
		const now = Date.now();
		const sod = startOfDay(now);
		const weekAgo = sod - 6 * 86_400_000;
		const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();

		const [visits, admitted, beds, rxPending, drugs, bills, claims, appts, preauths, enrolments] = await Promise.all([
			ctx.db.query('visits').withIndex('by_creation_time', (q) => q.gte('_creationTime', weekAgo)).collect(),
			ctx.db.query('admissions').withIndex('by_status', (q) => q.eq('status', 'admitted')).collect(),
			ctx.db.query('beds').collect(),
			ctx.db.query('prescriptions').withIndex('by_status', (q) => q.eq('status', 'pending')).collect(),
			ctx.db.query('drugs').collect(),
			ctx.db.query('hospitalBills').withIndex('by_creation_time', (q) => q.gte('_creationTime', monthStart)).collect(),
			outstandingClaims(ctx),
			ctx.db.query('appointments').withIndex('by_scheduled', (q) => q.gte('scheduledAt', sod).lt('scheduledAt', sod + 86_400_000)).collect(),
			ctx.db.query('preauths').withIndex('by_status', (q) => q.eq('status', 'requested')).collect(),
			liveEnrolments(ctx, new Date(now).toISOString().slice(0, 10))
		]);

		const todayVisits = visits.filter((x) => x._creationTime >= sod);
		const days = Array.from({ length: 7 }, (_, i) => {
			const start = weekAgo + i * 86_400_000;
			return {
				label: new Date(start).toLocaleDateString('en-NG', { weekday: 'short' }),
				value: visits.filter((x) => x._creationTime >= start && x._creationTime < start + 86_400_000).length
			};
		});
		const payerMix = (['self', 'nhis', 'hmo', 'corporate'] as const).map((p) => ({ payer: p, count: visits.filter((x) => x.payer === p).length }));
		const occupied = beds.filter((b) => b.status === 'occupied').length;
		const wards = await ctx.db.query('wards').collect();
		const wardStats = wards
			.filter((w) => w.active)
			.map((w) => {
				const wb = beds.filter((b) => b.wardId === w._id);
				return { _id: w._id, name: w.name, total: wb.length, occupied: wb.filter((b) => b.status === 'occupied').length };
			});
		const paymentsToday = bills.flatMap((b) => b.payments).filter((p) => p.at >= sod).reduce((s, p) => s + p.amount, 0);
		const revenueMonth = bills.filter((b) => b.status !== 'void').reduce((s, b) => s + b.subtotal, 0);
		const claimsOutstanding = claims.reduce((s, c) => s + owed(c), 0);
		const recent = await Promise.all(
			todayVisits
				.sort((a, b) => b._creationTime - a._creationTime)
				.slice(0, 8)
				.map(async (x) => ({ ...x, ...(await patientBrief(ctx, x.patientId)) }))
		);

		return {
			opdToday: todayVisits.length,
			waiting: todayVisits.filter((x) => ['waiting', 'triaged'].includes(x.status)).length,
			inConsult: todayVisits.filter((x) => x.status === 'in_consultation').length,
			emergencies: todayVisits.filter((x) => x.type === 'emergency' || x.triageLevel === 'red').length,
			admitted: admitted.length,
			beds: { total: beds.length, occupied, rate: beds.length ? Math.round((occupied / beds.length) * 100) : 0 },
			rxPending: rxPending.length,
			lowStock: drugs.filter((d) => d.active && d.quantity <= d.reorderLevel).length,
			appointmentsToday: appts.filter((a) => a.status !== 'cancelled').length,
			paymentsToday,
			revenueMonth,
			claimsOutstanding,
			preauthPending: preauths.length,
			activeEnrolees: enrolments.length,
			days,
			payerMix,
			wardStats,
			recent
		};
	}
});

/** Everything the hospital knows about one patient. */
export const chart = query({
	args: { token: v.string(), patientId: v.id('patients') },
	handler: async (ctx, { token, patientId }) => {
		await requireHospital(ctx, token);
		const patient = await ctx.db.get(patientId);
		if (!patient) throw new ConvexError('Patient not found.');
		const [visits, admissions, prescriptions, orders, bills, enrolments, notes, appointments] = await Promise.all([
			ctx.db.query('visits').withIndex('by_patient', (q) => q.eq('patientId', patientId)).order('desc').collect(),
			ctx.db.query('admissions').withIndex('by_patient', (q) => q.eq('patientId', patientId)).order('desc').collect(),
			ctx.db.query('prescriptions').withIndex('by_patient', (q) => q.eq('patientId', patientId)).order('desc').collect(),
			ctx.db.query('orders').withIndex('by_patient', (q) => q.eq('patientId', patientId)).order('desc').collect(),
			ctx.db.query('hospitalBills').withIndex('by_patient', (q) => q.eq('patientId', patientId)).order('desc').collect(),
			ctx.db.query('enrolments').withIndex('by_patient', (q) => q.eq('patientId', patientId)).collect(),
			ctx.db.query('clinicalNotes').withIndex('by_patient', (q) => q.eq('patientId', patientId)).order('desc').take(30),
			ctx.db.query('appointments').withIndex('by_patient', (q) => q.eq('patientId', patientId)).order('desc').collect()
		]);
		const cover = await Promise.all(
			enrolments.map(async (e) => ({ ...e, hmoName: (await ctx.db.get(e.hmoId))?.name ?? '—', planName: (await ctx.db.get(e.planId))?.name ?? '—' }))
		);
		const wardNames = new Map((await ctx.db.query('wards').collect()).map((w) => [w._id, w.name]));
		return {
			patient: { ...patient, name: [patient.firstName, patient.otherNames, patient.lastName].filter(Boolean).join(' ') },
			visits,
			admissions: admissions.map((a) => ({ ...a, wardName: wardNames.get(a.wardId) ?? '—' })),
			prescriptions,
			orders: orders.filter((o) => o.source === 'hospital'),
			bills,
			enrolments: cover,
			notes,
			appointments
		};
	}
});

/** Sidebar badges for the hospital workspace. */
export const counts = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const viewer = await requireHospital(ctx, token);
		const sod = startOfDay();
		const [visits, rx, pa, admitted, tasks, claims] = await Promise.all([
			ctx.db.query('visits').withIndex('by_creation_time', (q) => q.gte('_creationTime', sod)).collect(),
			ctx.db.query('prescriptions').withIndex('by_status', (q) => q.eq('status', 'pending')).collect(),
			ctx.db.query('preauths').withIndex('by_status', (q) => q.eq('status', 'requested')).collect(),
			ctx.db.query('admissions').withIndex('by_status', (q) => q.eq('status', 'admitted')).collect(),
			ctx.db.query('tasks').withIndex('by_assignee', (q) => q.eq('assigneeId', viewer._id)).collect(),
			ctx.db.query('claims').withIndex('by_status', (q) => q.eq('status', 'queried')).collect()
		]);
		return {
			waiting: visits.filter((x) => ['waiting', 'triaged'].includes(x.status)).length,
			rx: rx.length,
			nhis: pa.length + claims.length,
			admitted: admitted.length,
			tasks: tasks.filter((t) => t.status === 'todo' || t.status === 'in_progress').length
		};
	}
});
