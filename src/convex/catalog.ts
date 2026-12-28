import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { paramV } from './schema';
import { ADMIN_ROLES } from './lib/constants';
import { audit, requireRole } from './lib/server';

/** Public + authenticated catalog: the single source for every test dropdown. */
export const list = query({
	args: { includeInactive: v.optional(v.boolean()) },
	handler: async (ctx, { includeInactive }) => {
		const all = await ctx.db.query('tests').collect();
		return all
			.filter((t) => includeInactive || t.active)
			.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
	}
});

export const get = query({
	args: { id: v.id('tests') },
	handler: (ctx, { id }) => ctx.db.get(id)
});

export const upsert = mutation({
	args: {
		token: v.string(),
		id: v.optional(v.id('tests')),
		code: v.string(),
		name: v.string(),
		category: v.string(),
		department: v.string(),
		sampleType: v.string(),
		container: v.optional(v.string()),
		price: v.number(),
		turnaroundHours: v.number(),
		description: v.optional(v.string()),
		preparation: v.optional(v.string()),
		reportStyle: v.union(v.literal('parameters'), v.literal('narrative')),
		parameters: v.array(paramV),
		active: v.boolean()
	},
	handler: async (ctx, { token, id, ...data }) => {
		const viewer = await requireRole(ctx, token, ADMIN_ROLES);
		data.code = data.code.trim().toUpperCase();
		if (data.price < 0) throw new ConvexError('Price cannot be negative.');
		const dupe = await ctx.db
			.query('tests')
			.withIndex('by_code', (q) => q.eq('code', data.code))
			.unique();
		if (dupe && dupe._id !== id) throw new ConvexError(`Test code ${data.code} is already in use.`);
		if (id) {
			await ctx.db.patch(id, data);
			await audit(ctx, viewer, 'update_test', 'tests', id, data.name);
			return id;
		}
		const newId = await ctx.db.insert('tests', data);
		await audit(ctx, viewer, 'create_test', 'tests', newId, data.name);
		return newId;
	}
});

export const setActive = mutation({
	args: { token: v.string(), id: v.id('tests'), active: v.boolean() },
	handler: async (ctx, { token, id, active }) => {
		const viewer = await requireRole(ctx, token, ADMIN_ROLES);
		await ctx.db.patch(id, { active });
		await audit(ctx, viewer, active ? 'activate_test' : 'deactivate_test', 'tests', id);
	}
});
