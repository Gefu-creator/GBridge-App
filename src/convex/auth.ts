import { ConvexError, v } from 'convex/values';
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import type { Doc } from './_generated/dataModel';
import {
	assertPasswordPolicy,
	audit,
	getSessionUser,
	hashPassword,
	queueMessage,
	randomToken,
	requireAccount,
	requireViewer,
	revokeSessions,
	sha256Hex,
	siteUrl,
	twoFactorRequired
} from './lib/server';
import { LOCK_MINUTES, clearFailures, emailKey, lockedMessage, minutesLocked, recordFailure } from './lib/signInThrottle';
import {
	newRecoveryCodes,
	newTotpSecret,
	normalizeRecoveryCode,
	otpauthUrl,
	verifyTotp
} from './lib/totp';

const SESSION_DAYS = 7;
const CHALLENGE_MINUTES = 5;
const RESET_MINUTES = 30;
const RESETS_PER_HOUR = 3;

async function startSession(ctx: MutationCtx, user: Doc<'users'>, userAgent?: string) {
	const token = randomToken(32);
	await ctx.db.insert('sessions', {
		userId: user._id,
		token,
		expiresAt: Date.now() + SESSION_DAYS * 86_400_000,
		userAgent
	});
	await ctx.db.patch(user._id, { lastLoginAt: Date.now() });
	return { token, role: user.role, mustChangePassword: user.mustChangePassword };
}

async function assertCanSignIn(ctx: MutationCtx, user: Doc<'users'>) {
	if (user.status !== 'active')
		throw new ConvexError('This account is suspended. Contact GBridge support.');
	if (user.clinicId) {
		const clinic = await ctx.db.get(user.clinicId);
		if (clinic && clinic.status !== 'active')
			throw new ConvexError(`Your clinic account is ${clinic.status}. Contact GBridge partnerships.`);
	}
}

/** Security notice to the account owner (password or 2FA changes). */
async function securityEmail(ctx: MutationCtx, user: Doc<'users'>, subject: string, body: string) {
	await queueMessage(ctx, {
		channel: 'email',
		to: user.email,
		subject,
		body: `${body}\nIf this was not you, contact GBridge support immediately so we can secure your account.`,
		link: `${siteUrl()}/login`,
		kind: 'security'
	});
}

/** Count a wrong password or code; on the attempt that locks the account, record it and tell the owner. */
async function failedSignIn(ctx: MutationCtx, email: string, user: Doc<'users'> | null, what: 'password' | 'code') {
	const result = await recordFailure(ctx, email);
	if (result.locked && user) {
		await audit(ctx, user, 'sign_in_locked', 'users', user._id, `Too many wrong ${what}s`);
		await securityEmail(ctx, user, 'Your GBridge account is locked for a short time', `Several wrong ${what}s were entered for your account, so sign-in is paused for ${LOCK_MINUTES} minutes.`);
	}
	return result;
}

const attemptsLeft = (left: number) => (left <= 2 ? ` ${left} attempt${left === 1 ? '' : 's'} left before a ${LOCK_MINUTES}-minute lock.` : '');

/* ------------------------------------------------------------------ */
/* Sign-in                                                             */
/* ------------------------------------------------------------------ */

/**
 * First sign-in step. Wrong passwords return `{ ok: false }` instead of
 * throwing, so the failure count is saved (a thrown error rolls it back).
 */
export const login = mutation({
	args: { email: v.string(), password: v.string(), userAgent: v.optional(v.string()) },
	handler: async (ctx, { email, password, userAgent }) => {
		const key = emailKey(email);
		const wait = await minutesLocked(ctx, key);
		if (wait) return { ok: false as const, error: lockedMessage(wait) };
		const user = await ctx.db
			.query('users')
			.withIndex('by_email', (q) => q.eq('email', key))
			.unique();
		// Hash even for unknown addresses, so timing does not show which exist.
		const hash = await hashPassword(password, user?.salt ?? 'no-such-account');
		if (!user || hash !== user.passwordHash) {
			const { locked, left } = await failedSignIn(ctx, key, user, 'password');
			return { ok: false as const, error: locked ? lockedMessage(LOCK_MINUTES) : `Invalid email or password.${attemptsLeft(left)}` };
		}
		await assertCanSignIn(ctx, user);

		if (user.totpEnabled && user.totpSecret) {
			// Password is right; ask for the authenticator code before issuing a session.
			const old = await ctx.db
				.query('loginChallenges')
				.withIndex('by_user', (q) => q.eq('userId', user._id))
				.collect();
			for (const c of old) await ctx.db.delete(c._id);
			const challenge = randomToken(32);
			await ctx.db.insert('loginChallenges', {
				userId: user._id,
				tokenHash: await sha256Hex(challenge),
				expiresAt: Date.now() + CHALLENGE_MINUTES * 60_000,
				attempts: 0,
				userAgent
			});
			// The failure count stays until the code is right too.
			return { ok: true as const, twoFactor: true as const, challenge };
		}

		await clearFailures(ctx, key);
		const session = await startSession(ctx, user, userAgent);
		await audit(ctx, user, 'login', 'users', user._id);
		return { ok: true as const, twoFactor: false as const, ...session };
	}
});

/**
 * Second sign-in step. Returns `{ ok: false }` instead of throwing on a wrong
 * code, so the attempt counter is saved (a thrown error rolls the mutation back).
 */
export const verifyTwoFactor = mutation({
	args: { challenge: v.string(), code: v.string(), userAgent: v.optional(v.string()) },
	handler: async (ctx, { challenge, code, userAgent }) => {
		const tokenHash = await sha256Hex(challenge);
		const row = await ctx.db
			.query('loginChallenges')
			.withIndex('by_token_hash', (q) => q.eq('tokenHash', tokenHash))
			.unique();
		const restart = (error: string) => ({ ok: false as const, restart: true, error });
		if (!row || row.expiresAt < Date.now()) {
			if (row) await ctx.db.delete(row._id);
			return restart('Your sign-in attempt expired. Please enter your password again.');
		}
		const user = await ctx.db.get(row.userId);
		if (!user || !user.totpEnabled || !user.totpSecret) {
			await ctx.db.delete(row._id);
			return restart('Please sign in again.');
		}
		const wait = await minutesLocked(ctx, user.email);
		if (wait) {
			await ctx.db.delete(row._id);
			return restart(lockedMessage(wait));
		}
		const cleaned = code.trim();
		let method: 'totp' | 'recovery' | null = null;
		if (/^\d[\d\s]*$/.test(cleaned)) {
			const step = await verifyTotp(user.totpSecret, cleaned, user.totpLastStep ?? -1);
			if (step !== null) {
				await ctx.db.patch(user._id, { totpLastStep: step });
				method = 'totp';
			}
		} else {
			const hash = await sha256Hex(normalizeRecoveryCode(cleaned));
			const codes = user.recoveryCodes ?? [];
			if (codes.includes(hash)) {
				await ctx.db.patch(user._id, { recoveryCodes: codes.filter((c) => c !== hash) });
				method = 'recovery';
			}
		}
		if (!method) {
			const { locked, left } = await failedSignIn(ctx, user.email, user, 'code');
			if (locked) {
				await ctx.db.delete(row._id);
				return restart(lockedMessage(LOCK_MINUTES));
			}
			await ctx.db.patch(row._id, { attempts: row.attempts + 1 });
			return { ok: false as const, restart: false, error: `That code is not right. ${left} attempt${left === 1 ? '' : 's'} left.` };
		}
		await ctx.db.delete(row._id);
		try {
			await assertCanSignIn(ctx, user);
		} catch (e) {
			return restart(e instanceof ConvexError ? String(e.data) : 'Unable to sign in.');
		}
		await clearFailures(ctx, user.email);
		const session = await startSession(ctx, user, userAgent ?? row.userAgent);
		await audit(ctx, user, 'login', 'users', user._id, method === 'recovery' ? 'with recovery code' : 'with authenticator');
		const left = (user.recoveryCodes?.length ?? 0) - (method === 'recovery' ? 1 : 0);
		if (method === 'recovery')
			await securityEmail(ctx, user, 'A GBridge recovery code was used', `A recovery code was used to sign in to your account. You have ${left} recovery code${left === 1 ? '' : 's'} left.`);
		return { ok: true as const, ...session, recoveryCodesLeft: left, usedRecovery: method === 'recovery' };
	}
});

export const logout = mutation({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const s = await ctx.db
			.query('sessions')
			.withIndex('by_token', (q) => q.eq('token', token))
			.unique();
		if (s) await ctx.db.delete(s._id);
	}
});

export const me = query({
	args: { token: v.optional(v.string()) },
	handler: async (ctx, { token }) => {
		const user = await getSessionUser(ctx, token);
		if (!user) return null;
		const required = await twoFactorRequired(ctx, user);
		const clinic = user.clinicId ? await ctx.db.get(user.clinicId) : null;
		const patient = user.patientId ? await ctx.db.get(user.patientId) : null;
		return {
			_id: user._id,
			name: user.name,
			email: user.email,
			phone: user.phone,
			role: user.role,
			title: user.title,
			council: user.council,
			licenseNo: user.licenseNo,
			mustChangePassword: user.mustChangePassword,
			twoFactorEnabled: !!user.totpEnabled,
			twoFactorRequired: required,
			twoFactorSetupRequired: required && !user.totpEnabled,
			recoveryCodesLeft: user.recoveryCodes?.length ?? 0,
			clinic: clinic
				? { _id: clinic._id, name: clinic.name, code: clinic.code, tier: clinic.tier, status: clinic.status }
				: null,
			patient: patient
				? {
						_id: patient._id,
						patientNo: patient.patientNo,
						name: `${patient.firstName} ${patient.lastName}`
					}
				: null
		};
	}
});

export const changePassword = mutation({
	args: { token: v.string(), currentPassword: v.string(), newPassword: v.string() },
	handler: async (ctx, { token, currentPassword, newPassword }) => {
		const user = await requireAccount(ctx, token);
		if ((await hashPassword(currentPassword, user.salt)) !== user.passwordHash)
			throw new ConvexError('Your current password is incorrect.');
		assertPasswordPolicy(newPassword);
		if (newPassword === currentPassword) throw new ConvexError('Choose a password you have not used before.');
		const salt = randomToken(16);
		await ctx.db.patch(user._id, {
			salt,
			passwordHash: await hashPassword(newPassword, salt),
			mustChangePassword: false
		});
		await revokeSessions(ctx, user._id, token);
		await audit(ctx, user, 'change_password', 'users', user._id);
		if (!user.mustChangePassword)
			await securityEmail(ctx, user, 'Your GBridge password was changed', 'The password for your GBridge account was just changed and your other devices were signed out.');
	}
});

export const updateProfile = mutation({
	args: {
		token: v.string(),
		name: v.string(),
		phone: v.optional(v.string()),
		title: v.optional(v.string()),
		council: v.optional(v.string()),
		licenseNo: v.optional(v.string())
	},
	handler: async (ctx, { token, ...patch }) => {
		const user = await requireViewer(ctx, token);
		await ctx.db.patch(user._id, patch);
		await audit(ctx, user, 'update_profile', 'users', user._id);
	}
});

/* ------------------------------------------------------------------ */
/* Self-service password reset                                         */
/* ------------------------------------------------------------------ */

/** Always succeeds, so the response never reveals whether an email is registered. */
export const requestPasswordReset = mutation({
	args: { email: v.string() },
	handler: async (ctx, { email }) => {
		const user = await ctx.db
			.query('users')
			.withIndex('by_email', (q) => q.eq('email', email.trim().toLowerCase()))
			.unique();
		if (!user || user.status !== 'active') return { ok: true };
		const recent = await ctx.db
			.query('passwordResets')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
		const hourAgo = Date.now() - 3_600_000;
		if (recent.filter((r) => r._creationTime > hourAgo).length >= RESETS_PER_HOUR) return { ok: true };
		// Only the newest link works.
		for (const r of recent) if (!r.usedAt) await ctx.db.patch(r._id, { usedAt: Date.now() });
		const token = randomToken(32);
		await ctx.db.insert('passwordResets', {
			userId: user._id,
			tokenHash: await sha256Hex(token),
			expiresAt: Date.now() + RESET_MINUTES * 60_000
		});
		await queueMessage(ctx, {
			channel: 'email',
			to: user.email,
			subject: 'Reset your GBridge password',
			body: `Hello ${user.name},\nWe received a request to reset the password for your GBridge account. Use the button below within ${RESET_MINUTES} minutes. The link works once.\nIf you did not ask for this, you can ignore this email; your password will not change.`,
			link: `${siteUrl()}/reset-password/${token}`,
			kind: 'password_reset'
		});
		await audit(ctx, null, 'password_reset_requested', 'users', user._id);
		return { ok: true };
	}
});

async function findReset(ctx: QueryCtx | MutationCtx, tokenHash: string) {
	const row = await ctx.db
		.query('passwordResets')
		.withIndex('by_token_hash', (q) => q.eq('tokenHash', tokenHash))
		.unique();
	return row && !row.usedAt && row.expiresAt > Date.now() ? row : null;
}

function maskEmail(email: string) {
	const [name, domain] = email.split('@');
	return `${name.slice(0, 2)}${'•'.repeat(Math.max(1, name.length - 2))}@${domain}`;
}

export const checkResetToken = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const row = await findReset(ctx, await sha256Hex(token));
		if (!row) return { valid: false as const };
		const user = await ctx.db.get(row.userId);
		if (!user || user.status !== 'active') return { valid: false as const };
		return { valid: true as const, email: maskEmail(user.email), expiresAt: row.expiresAt, twoFactor: !!user.totpEnabled };
	}
});

export const resetPassword = mutation({
	args: { resetToken: v.string(), newPassword: v.string() },
	handler: async (ctx, { resetToken, newPassword }) => {
		const row = await findReset(ctx, await sha256Hex(resetToken));
		if (!row) throw new ConvexError('This reset link is invalid or has expired. Request a new one.');
		const user = await ctx.db.get(row.userId);
		if (!user || user.status !== 'active') throw new ConvexError('This account cannot be reset. Contact GBridge support.');
		assertPasswordPolicy(newPassword);
		const salt = randomToken(16);
		await ctx.db.patch(user._id, { salt, passwordHash: await hashPassword(newPassword, salt), mustChangePassword: false });
		const all = await ctx.db
			.query('passwordResets')
			.withIndex('by_user', (q) => q.eq('userId', user._id))
			.collect();
		for (const r of all) if (!r.usedAt) await ctx.db.patch(r._id, { usedAt: Date.now() });
		await revokeSessions(ctx, user._id);
		await clearFailures(ctx, user.email);
		await audit(ctx, user, 'password_reset', 'users', user._id, 'self-service link');
		await securityEmail(ctx, user, 'Your GBridge password was reset', 'Your password was reset using a link sent to this email address, and every device was signed out.');
		return { email: user.email };
	}
});

/* ------------------------------------------------------------------ */
/* Two-factor authentication management                                */
/* ------------------------------------------------------------------ */

export const startTwoFactorSetup = mutation({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const user = await requireAccount(ctx, token);
		if (user.totpEnabled) throw new ConvexError('Two-step sign-in is already on. Turn it off first to set up a new device.');
		const secret = newTotpSecret();
		await ctx.db.patch(user._id, { totpPendingSecret: secret });
		return { secret, otpauthUrl: otpauthUrl(secret, user.email) };
	}
});

async function issueRecoveryCodes() {
	const codes = newRecoveryCodes();
	return { codes, hashes: await Promise.all(codes.map((c) => sha256Hex(c))) };
}

export const confirmTwoFactorSetup = mutation({
	args: { token: v.string(), code: v.string() },
	handler: async (ctx, { token, code }) => {
		const user = await requireAccount(ctx, token);
		if (!user.totpPendingSecret) throw new ConvexError('Start the setup again — the QR code has expired.');
		const step = await verifyTotp(user.totpPendingSecret, code);
		if (step === null) throw new ConvexError('That code is not right. Check the time on your phone and enter the newest 6-digit code.');
		const { codes, hashes } = await issueRecoveryCodes();
		await ctx.db.patch(user._id, {
			totpEnabled: true,
			totpSecret: user.totpPendingSecret,
			totpPendingSecret: undefined,
			totpLastStep: step,
			recoveryCodes: hashes
		});
		// Devices signed in with the password alone must sign in again.
		await revokeSessions(ctx, user._id, token);
		await audit(ctx, user, 'two_factor_enabled', 'users', user._id);
		await securityEmail(ctx, user, 'Two-step sign-in is on', 'Two-step sign-in was turned on for your GBridge account. You will now need your authenticator app or a recovery code to sign in.');
		return { recoveryCodes: codes };
	}
});

export const regenerateRecoveryCodes = mutation({
	args: { token: v.string(), code: v.string() },
	handler: async (ctx, { token, code }) => {
		const user = await requireViewer(ctx, token);
		if (!user.totpEnabled || !user.totpSecret) throw new ConvexError('Two-step sign-in is not on.');
		const step = await verifyTotp(user.totpSecret, code, user.totpLastStep ?? -1);
		if (step === null) throw new ConvexError('That code is not right. Enter the newest code from your authenticator app.');
		const { codes, hashes } = await issueRecoveryCodes();
		await ctx.db.patch(user._id, { recoveryCodes: hashes, totpLastStep: step });
		await audit(ctx, user, 'recovery_codes_regenerated', 'users', user._id);
		return { recoveryCodes: codes };
	}
});

export const disableTwoFactor = mutation({
	args: { token: v.string(), password: v.string() },
	handler: async (ctx, { token, password }) => {
		const user = await requireViewer(ctx, token);
		if (!user.totpEnabled) return;
		if (await twoFactorRequired(ctx, user)) throw new ConvexError('Your role requires two-step sign-in, so it cannot be turned off.');
		if ((await hashPassword(password, user.salt)) !== user.passwordHash)
			throw new ConvexError('Your password is incorrect.');
		await ctx.db.patch(user._id, {
			totpEnabled: false,
			totpSecret: undefined,
			totpPendingSecret: undefined,
			totpLastStep: undefined,
			recoveryCodes: undefined
		});
		await audit(ctx, user, 'two_factor_disabled', 'users', user._id);
		await securityEmail(ctx, user, 'Two-step sign-in was turned off', 'Two-step sign-in was turned off for your GBridge account. Only your password is now needed to sign in.');
	}
});

/**
 * Last-resort recovery for whoever runs the deployment, e.g. the only super
 * admin has lost both phone and recovery codes. Not callable from the app:
 * `npx convex run auth:resetTwoFactorByEmail '{"email":"name@example.com"}'`
 */
export const resetTwoFactorByEmail = internalMutation({
	args: { email: v.string() },
	handler: async (ctx, { email }) => {
		const user = await ctx.db
			.query('users')
			.withIndex('by_email', (q) => q.eq('email', emailKey(email)))
			.unique();
		if (!user) throw new ConvexError('No account with that email.');
		await ctx.db.patch(user._id, { totpEnabled: false, totpSecret: undefined, totpPendingSecret: undefined, totpLastStep: undefined, recoveryCodes: undefined });
		await revokeSessions(ctx, user._id);
		await clearFailures(ctx, user.email);
		await audit(ctx, null, 'two_factor_reset', 'users', user._id, 'from the command line');
		await securityEmail(ctx, user, 'Two-step sign-in was reset', 'Two-step sign-in was turned off on your account by the system administrator and your devices were signed out.');
	}
});
