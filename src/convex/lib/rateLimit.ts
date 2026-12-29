import { ConvexError } from 'convex/values';
import type { MutationCtx } from '../_generated/server';

/**
 * Fixed-window rate limit for public (signed-out) mutations. One small row per key, so it adds
 * no dependency and stays inside the mutation's transaction. Sign-in has its own per-email lockout
 * (signInThrottle) and password resets their own per-account cap.
 */
export async function rateLimit(ctx: MutationCtx, key: string, max: number, windowMs: number, message = 'Too many requests. Please try again later.') {
	const now = Date.now();
	const row = await ctx.db
		.query('rateLimits')
		.withIndex('by_key', (q) => q.eq('key', key))
		.unique();
	if (!row || now - row.windowStart >= windowMs) {
		if (row) await ctx.db.patch('rateLimits', row._id, { windowStart: now, count: 1 });
		else await ctx.db.insert('rateLimits', { key, windowStart: now, count: 1 });
		return;
	}
	if (row.count >= max) throw new ConvexError(message);
	await ctx.db.patch('rateLimits', row._id, { count: row.count + 1 });
}
