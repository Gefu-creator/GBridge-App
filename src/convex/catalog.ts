import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { discountTypeV, paramV } from './schema';
import { ADMIN_ROLES } from './lib/constants';
import { audit, naira, requireRole } from './lib/server';
import { testPrice } from './lib/pricing';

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

/**
 * The public price list: only what a visitor, a search engine or an AI assistant
 * needs. Smaller than `list`, so it is cheap to render on the server for every crawl.
 */
export const publicList = query({
	args: {},
	handler: async (ctx) => {
		const all = await ctx.db.query('tests').collect();
		return all
			.filter((t) => t.active)
			.map((t) => ({
				_id: t._id,
				code: t.code,
				name: t.name,
				category: t.category,
				sampleType: t.sampleType,
				price: t.price,
				discountType: t.discountType,
				discountValue: t.discountValue,
				discountUntil: t.discountUntil,
				discountLabel: t.discountLabel,
				turnaroundHours: t.turnaroundHours,
				description: t.description,
				preparation: t.preparation,
				updatedAt: t.priceUpdatedAt ?? t._creationTime
			}))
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
			const current = await ctx.db.get('tests', id);
			if (current?.discountType === 'amount' && (current.discountValue ?? 0) > data.price)
				throw new ConvexError(`This test has a ${naira(current.discountValue!)} discount. Lower or remove it in Admin → Test Pricing first.`);
			await ctx.db.patch(id, { ...data, priceUpdatedAt: Date.now() });
			await audit(ctx, viewer, 'update_test', 'tests', id, data.name);
			return id;
		}
		const newId = await ctx.db.insert('tests', { ...data, priceUpdatedAt: Date.now() });
		await audit(ctx, viewer, 'create_test', 'tests', newId, data.name);
		return newId;
	}
});

/**
 * The Admin console's price editor: the list price and the public discount.
 * Every dropdown, price list and new request reads them from here; requests
 * and invoices already raised keep the price they were raised at.
 */
export const setPricing = mutation({
	args: {
		token: v.string(),
		id: v.id('tests'),
		price: v.number(),
		discount: v.union(
			v.null(),
			v.object({
				type: discountTypeV,
				value: v.number(),
				until: v.optional(v.string()),
				label: v.optional(v.string())
			})
		)
	},
	handler: async (ctx, { token, id, price, discount }) => {
		const viewer = await requireRole(ctx, token, ADMIN_ROLES);
		const test = await ctx.db.get('tests', id);
		if (!test) throw new ConvexError('Test not found.');
		if (!Number.isFinite(price) || price < 0) throw new ConvexError('Enter a price of zero or more.');
		if (discount) {
			if (!Number.isFinite(discount.value) || discount.value <= 0) throw new ConvexError('Enter a discount greater than zero.');
			if (discount.type === 'percent' && discount.value > 100) throw new ConvexError('A percentage discount cannot exceed 100%.');
			if (discount.type === 'amount' && discount.value > price) throw new ConvexError(`The discount is more than the price (${naira(price)}).`);
			if (discount.until && !/^\d{4}-\d{2}-\d{2}$/.test(discount.until)) throw new ConvexError('Choose a valid end date.');
		}
		const next = {
			price,
			discountType: discount?.type,
			discountValue: discount?.value,
			discountUntil: discount?.until || undefined,
			discountLabel: discount?.label?.trim() || undefined,
			priceUpdatedAt: Date.now()
		};
		await ctx.db.patch('tests', id, next);
		const after = testPrice(next);
		await audit(
			ctx,
			viewer,
			'update_test_price',
			'tests',
			id,
			`${test.code}: ${naira(test.price)} → ${naira(price)}${after.badge ? ` (${after.badge}, pays ${naira(after.net)})` : ''}`
		);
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
