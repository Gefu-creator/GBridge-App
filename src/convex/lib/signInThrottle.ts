import type { MutationCtx } from '../_generated/server';
import type { Ctx } from './server';

/**
 * Account lockout. Wrong passwords and wrong two-step codes are counted per
 * email address, whether or not an account exists for it, so the responses do
 * not reveal which addresses are registered.
 */
export const MAX_FAILURES = 5;
export const WINDOW_MINUTES = 15;
export const LOCK_MINUTES = 15;

const MINUTE = 60_000;
const STALE_MS = 24 * 60 * MINUTE;

export const emailKey = (email: string) => email.trim().toLowerCase();

const find = (ctx: Ctx, email: string) =>
	ctx.db.query('signInThrottle').withIndex('by_email', (q) => q.eq('email', emailKey(email))).unique();

export const lockedMessage = (minutes: number) =>
	`Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}, or reset your password.`;

/** Whole minutes left on a lock, or 0 when sign-in is allowed. */
export async function minutesLocked(ctx: Ctx, email: string) {
	const left = ((await find(ctx, email))?.lockedUntil ?? 0) - Date.now();
	return left > 0 ? Math.ceil(left / MINUTE) : 0;
}

export async function lockedUntil(ctx: Ctx, email: string) {
	const until = (await find(ctx, email))?.lockedUntil;
	return until && until > Date.now() ? until : undefined;
}

/**
 * Count one failed attempt. The caller must RETURN after this rather than
 * throw, because a thrown error would roll the count back.
 */
export async function recordFailure(ctx: MutationCtx, email: string) {
	const now = Date.now();
	const row = await find(ctx, email);
	// Old failures, and a lock that has run out, start a fresh count.
	const fresh = !row || now - row.firstFailureAt > WINDOW_MINUTES * MINUTE || (row.lockedUntil !== undefined && row.lockedUntil <= now);
	const failures = fresh ? 1 : row.failures + 1;
	const locked = failures >= MAX_FAILURES;
	const doc = {
		email: emailKey(email),
		failures,
		firstFailureAt: fresh ? now : row.firstFailureAt,
		lockedUntil: locked ? now + LOCK_MINUTES * MINUTE : undefined,
		updatedAt: now
	};
	if (row) await ctx.db.patch(row._id, doc);
	else await ctx.db.insert('signInThrottle', doc);
	// Keep the table from growing with addresses that were only ever guessed.
	const stale = await ctx.db.query('signInThrottle').withIndex('by_updated', (q) => q.lt('updatedAt', now - STALE_MS)).take(5);
	for (const s of stale) await ctx.db.delete(s._id);
	return { locked, left: MAX_FAILURES - failures };
}

export async function clearFailures(ctx: MutationCtx, email: string) {
	const row = await find(ctx, email);
	if (row) await ctx.db.delete(row._id);
}
