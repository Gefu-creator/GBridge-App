import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { getViewer, requireViewer } from './lib/server';

export const mine = query({
	args: { token: v.optional(v.string()), limit: v.optional(v.number()) },
	handler: async (ctx, { token, limit }) => {
		const viewer = await getViewer(ctx, token);
		if (!viewer) return { items: [], unread: 0 };
		limit = Math.min(Math.max(1, Math.floor(limit ?? 30)), 100);
		const unread = await ctx.db
			.query('notifications')
			.withIndex('by_user_read', (q) => q.eq('userId', viewer._id).eq('read', false))
			.collect();
		const read = await ctx.db
			.query('notifications')
			.withIndex('by_user_read', (q) => q.eq('userId', viewer._id).eq('read', true))
			.order('desc')
			.take(limit ?? 30);
		const items = [...unread, ...read].sort((a, b) => b._creationTime - a._creationTime).slice(0, limit ?? 30);
		return { items, unread: unread.length };
	}
});

export const markRead = mutation({
	args: { token: v.string(), id: v.optional(v.id('notifications')) },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireViewer(ctx, token);
		if (id) {
			const n = await ctx.db.get(id);
			if (n && n.userId === viewer._id) await ctx.db.patch(id, { read: true });
			return;
		}
		const unread = await ctx.db
			.query('notifications')
			.withIndex('by_user_read', (q) => q.eq('userId', viewer._id).eq('read', false))
			.collect();
		for (const n of unread) await ctx.db.patch(n._id, { read: true });
	}
});
