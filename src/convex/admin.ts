import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { LAB_KEY, readSnapshot, type LabSnapshot } from './lib/snapshots';
import { ADMIN_ROLES, LAB_ROLES } from './lib/constants';
import { createAccount } from './lib/accounts';
import { audit, getSettings, hashPassword, publicUser, queueMessage, randomToken, requireRole, revokeSessions, siteUrl, tempPassword } from './lib/server';
import { roleV } from './schema';
import { clearFailures, lockedUntil } from './lib/signInThrottle';

export const users = query({
	args: { token: v.string(), scope: v.optional(v.union(v.literal('lab'), v.literal('clinic'), v.literal('patient'))) },
	handler: async (ctx, { token, scope }) => {
		await requireRole(ctx, token, ADMIN_ROLES);
		const all = await ctx.db.query('users').order('desc').collect();
		const filtered = all.filter((u) =>
			!scope
				? true
				: scope === 'lab'
					? LAB_ROLES.includes(u.role)
					: scope === 'clinic'
						? u.role === 'clinic_admin' || u.role === 'clinic_staff'
						: u.role === 'patient'
		);
		return Promise.all(
			filtered.map(async (u) => {
				const clinic = u.clinicId ? await ctx.db.get(u.clinicId) : null;
				return { ...publicUser(u), clinicName: clinic?.name, lockedUntil: await lockedUntil(ctx, u.email) };
			})
		);
	}
});

export const createStaff = mutation({
	args: {
		token: v.string(),
		name: v.string(),
		email: v.string(),
		phone: v.optional(v.string()),
		role: roleV,
		title: v.optional(v.string()),
		council: v.optional(v.string()),
		licenseNo: v.optional(v.string()),
		sendCredentials: v.boolean()
	},
	handler: async (ctx, { token, sendCredentials, ...input }) => {
		const viewer = await requireRole(ctx, token, ADMIN_ROLES);
		if (!LAB_ROLES.includes(input.role)) throw new ConvexError('Use clinic onboarding to add clinic users.');
		if (input.role === 'super_admin' && viewer.role !== 'super_admin')
			throw new ConvexError('Only a super administrator can create another super administrator.');
		const account = await createAccount(ctx, { ...input, createdBy: viewer._id });
		if (sendCredentials)
			await queueMessage(ctx, {
				channel: 'email',
				to: account.email,
				subject: 'Your GBridge staff account',
				body: `Hello ${input.name}, an account has been created for you on GBridge LIMS.\nEmail: ${account.email}\nTemporary password: ${account.password}`,
				link: `${siteUrl()}/login`,
				kind: 'credentials'
			});
		await audit(ctx, viewer, 'create_staff', 'users', account.userId, `${input.email} (${input.role})`);
		return account;
	}
});

export const updateUser = mutation({
	args: {
		token: v.string(),
		id: v.id('users'),
		role: v.optional(roleV),
		status: v.optional(v.union(v.literal('active'), v.literal('suspended'))),
		title: v.optional(v.string()),
		council: v.optional(v.string()),
		licenseNo: v.optional(v.string())
	},
	handler: async (ctx, { token, id, ...patch }) => {
		const viewer = await requireRole(ctx, token, ADMIN_ROLES);
		const user = await ctx.db.get(id);
		if (!user) throw new ConvexError('User not found.');
		if (id === viewer._id && (patch.status === 'suspended' || (patch.role && patch.role !== viewer.role)))
			throw new ConvexError('You cannot suspend or change the role of your own account.');
		if (user.role === 'super_admin' && viewer.role !== 'super_admin') throw new ConvexError('Not allowed.');
		if (patch.role && LAB_ROLES.includes(user.role) !== LAB_ROLES.includes(patch.role))
			throw new ConvexError('Staff roles can only be changed to other staff roles.');
		const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
		await ctx.db.patch(id, clean);
		if (patch.status === 'suspended') {
			const sessions = await ctx.db.query('sessions').withIndex('by_user', (q) => q.eq('userId', id)).collect();
			for (const s of sessions) await ctx.db.delete(s._id);
		}
		await audit(ctx, viewer, 'update_user', 'users', id, JSON.stringify(clean));
	}
});

export const resetPassword = mutation({
	args: { token: v.string(), id: v.id('users'), send: v.boolean() },
	handler: async (ctx, { token, id, send }) => {
		const viewer = await requireRole(ctx, token, ADMIN_ROLES.concat(['receptionist']));
		const user = await ctx.db.get(id);
		if (!user) throw new ConvexError('User not found.');
		if (viewer.role === 'receptionist' && LAB_ROLES.includes(user.role))
			throw new ConvexError('Front desk can only reset patient and clinic passwords.');
		const password = tempPassword();
		const salt = randomToken(16);
		await ctx.db.patch(id, { salt, passwordHash: await hashPassword(password, salt), mustChangePassword: true });
		await revokeSessions(ctx, id);
		await clearFailures(ctx, user.email);
		if (send)
			await queueMessage(ctx, {
				channel: 'email',
				to: user.email,
				subject: 'Your GBridge password was reset',
				body: `Your temporary password is ${password}. You will be asked to choose a new one when you sign in.`,
				link: `${siteUrl()}/login`,
				kind: 'credentials'
			});
		await audit(ctx, viewer, 'reset_password', 'users', id);
		return { email: user.email, password };
	}
});

/**
 * Turns off two-step sign-in for a user who lost their phone and recovery
 * codes. Super admins only, and never on their own account (they use the
 * account page), so one compromised admin cannot quietly strip another's 2FA.
 */
export const resetTwoFactor = mutation({
	args: { token: v.string(), id: v.id('users') },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireRole(ctx, token, ['super_admin']);
		if (viewer._id === id) throw new ConvexError('Manage your own two-step sign-in from My account.');
		const user = await ctx.db.get(id);
		if (!user) throw new ConvexError('User not found.');
		if (!user.totpEnabled) throw new ConvexError(`${user.name} does not have two-step sign-in turned on.`);
		await ctx.db.patch(id, {
			totpEnabled: false,
			totpSecret: undefined,
			totpPendingSecret: undefined,
			totpLastStep: undefined,
			recoveryCodes: undefined
		});
		await revokeSessions(ctx, id);
		await queueMessage(ctx, {
			channel: 'email',
			to: user.email,
			subject: 'Two-step sign-in was reset',
			body: `A GBridge administrator (${viewer.name}) turned off two-step sign-in on your account and signed out your devices. Sign in with your password and turn it on again from My account.\nIf you did not ask for this, contact GBridge support immediately.`,
			link: `${siteUrl()}/login`,
			kind: 'security'
		});
		await audit(ctx, viewer, 'two_factor_reset', 'users', id);
	}
});

/** Lift a sign-in lock early, once the person's identity is confirmed. */
export const unlockUser = mutation({
	args: { token: v.string(), id: v.id('users') },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireRole(ctx, token, ADMIN_ROLES);
		const user = await ctx.db.get(id);
		if (!user) throw new ConvexError('User not found.');
		if (user.role === 'super_admin' && viewer.role !== 'super_admin') throw new ConvexError('Not allowed.');
		await clearFailures(ctx, user.email);
		await audit(ctx, viewer, 'unlock_sign_in', 'users', id);
	}
});

export const auditLogs = query({
	args: { token: v.string(), entity: v.optional(v.string()), limit: v.optional(v.number()) },
	handler: async (ctx, { token, entity, limit }) => {
		await requireRole(ctx, token, ADMIN_ROLES);
		if (entity) return ctx.db.query('auditLogs').withIndex('by_entity', (q) => q.eq('entity', entity)).order('desc').take(limit ?? 300);
		return ctx.db.query('auditLogs').order('desc').take(limit ?? 300);
	}
});

export const settings = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireRole(ctx, token, LAB_ROLES);
		return getSettings(ctx);
	}
});

export const saveSettings = mutation({
	args: { token: v.string(), key: v.union(v.literal('labProfile'), v.literal('billing'), v.literal('delivery'), v.literal('security')), value: v.any() },
	handler: async (ctx, { token, key, value }) => {
		// Security rules are for the super administrator alone.
		const viewer = await requireRole(ctx, token, key === 'security' ? ['super_admin'] : ADMIN_ROLES);
		if (key === 'security' && typeof value?.requireTwoFactor !== 'boolean') throw new ConvexError('Invalid security setting.');
		const row = await ctx.db.query('settings').withIndex('by_key', (q) => q.eq('key', key)).unique();
		if (row) await ctx.db.patch(row._id, { value });
		else await ctx.db.insert('settings', { key, value });
		await audit(ctx, viewer, 'update_settings', 'settings', key, key === 'security' ? `Require two-step sign-in: ${value.requireTwoFactor ? 'on' : 'off'}` : undefined);
	}
});

export const systemStats = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireRole(ctx, token, ADMIN_ROLES);
		const now = Date.now();
		const [users, sessions, failed, queued, snap, logs] = await Promise.all([
			ctx.db.query('users').take(5000),
			ctx.db
				.query('sessions')
				.withIndex('by_expires', (q) => q.gt('expiresAt', now))
				.take(5000),
			ctx.db
				.query('messages')
				.withIndex('by_status', (q) => q.eq('status', 'failed'))
				.take(1000),
			ctx.db
				.query('messages')
				.withIndex('by_status', (q) => q.eq('status', 'queued'))
				.take(1000),
			readSnapshot<LabSnapshot>(ctx, LAB_KEY),
			ctx.db.query('auditLogs').order('desc').take(12)
		]);
		const roleCounts: Record<string, number> = {};
		for (const u of users) roleCounts[u.role] = (roleCounts[u.role] ?? 0) + 1;
		// Failed and queued are live (small, actionable); delivered totals come from the lab snapshot.
		const msg: Record<string, number> = { ...(snap?.data.messages ?? {}), failed: failed.length, queued: queued.length };
		return {
			users: users.length,
			suspended: users.filter((u) => u.status === 'suspended').length,
			activeSessions: sessions.length,
			roleCounts,
			messages: msg,
			recentActivity: logs,
			providers: {
				email: !!process.env.RESEND_API_KEY,
				whatsapp: !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
				paystack: !!process.env.PAYSTACK_SECRET_KEY,
				siteUrl: process.env.SITE_URL ?? 'http://localhost:5173 (default)'
			}
		};
	}
});
