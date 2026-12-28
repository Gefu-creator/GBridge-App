import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { ADMIN_ROLES } from './lib/constants';
import { describeRule } from './lib/pricing';
import { audit, isLab, notifyClinic, requireLab, requireRole, requireViewer } from './lib/server';
import { discountTypeV } from './schema';

/** Rules for one clinic. Clinics can only read their own; only GBridge can write. */
export const forClinic = query({
	args: { token: v.string(), clinicId: v.optional(v.id('clinics')) },
	handler: async (ctx, { token, clinicId }) => {
		const viewer = await requireViewer(ctx, token);
		const target = isLab(viewer) ? clinicId : viewer.clinicId;
		if (!target) return [];
		const rules = await ctx.db
			.query('discountRules')
			.withIndex('by_clinic', (q) => q.eq('clinicId', target))
			.collect();
		const out = [];
		for (const r of rules) {
			if (!isLab(viewer) && !r.active) continue;
			const test = r.testId ? await ctx.db.get(r.testId) : null;
			out.push({
				...r,
				testId: r.testId as string | undefined,
				testName: test?.name,
				testCode: test?.code,
				testPrice: test?.price,
				summary: describeRule(r)
			});
		}
		const order = { test: 0, category: 1, all: 2, order: 3 } as const;
		return out.sort((a, b) => order[a.scope] - order[b.scope]);
	}
});

/** Every rule across the network, for the lab's discount manager. */
export const all = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireLab(ctx, token);
		const rules = await ctx.db.query('discountRules').order('desc').collect();
		return Promise.all(
			rules.map(async (r) => {
				const clinic = await ctx.db.get(r.clinicId);
				const test = r.testId ? await ctx.db.get(r.testId) : null;
				return {
					...r,
					clinicName: clinic?.name ?? '—',
					clinicCode: clinic?.code ?? '',
					testName: test?.name,
					testCode: test?.code,
					summary: describeRule(r)
				};
			})
		);
	}
});

export const save = mutation({
	args: {
		token: v.string(),
		id: v.optional(v.id('discountRules')),
		clinicId: v.id('clinics'),
		scope: v.union(v.literal('all'), v.literal('category'), v.literal('test'), v.literal('order')),
		category: v.optional(v.string()),
		testId: v.optional(v.id('tests')),
		type: discountTypeV,
		value: v.number(),
		minSubtotal: v.optional(v.number()),
		minTests: v.optional(v.number()),
		validUntil: v.optional(v.string()),
		label: v.optional(v.string()),
		active: v.boolean()
	},
	handler: async (ctx, { token, id, ...rule }) => {
		const viewer = await requireRole(ctx, token, ADMIN_ROLES.concat(['accountant']));
		if (rule.value <= 0) throw new ConvexError('Enter a discount greater than zero.');
		if (rule.type === 'percent' && rule.value > 100) throw new ConvexError('A percentage discount cannot exceed 100%.');
		if (rule.scope === 'test' && !rule.testId) throw new ConvexError('Select the test this discount applies to.');
		if (rule.scope === 'category' && !rule.category) throw new ConvexError('Select the test category.');
		if (rule.scope === 'test' && rule.type === 'amount') {
			const test = await ctx.db.get(rule.testId!);
			if (test && rule.value > test.price)
				throw new ConvexError(`The discount exceeds the test price (₦${test.price.toLocaleString()}).`);
		}
		if (rule.scope !== 'test') rule.testId = undefined;
		if (rule.scope !== 'category') rule.category = undefined;
		// Only one live rule per exact target so precedence stays predictable.
		const siblings = await ctx.db
			.query('discountRules')
			.withIndex('by_clinic', (q) => q.eq('clinicId', rule.clinicId))
			.collect();
		const clash = siblings.find(
			(s) =>
				s._id !== id &&
				s.active &&
				rule.active &&
				s.scope === rule.scope &&
				s.scope !== 'order' &&
				s.testId === rule.testId &&
				s.category === rule.category
		);
		if (clash) throw new ConvexError('An active rule already targets this scope. Edit or pause it instead.');
		let ruleId = id;
		if (id) await ctx.db.patch(id, rule);
		else ruleId = await ctx.db.insert('discountRules', { ...rule, createdBy: viewer._id });
		await notifyClinic(ctx, rule.clinicId, {
			title: 'Partner discount updated',
			body: `GBridge ${id ? 'updated' : 'added'} a discount: ${describeRule(rule)} (${rule.scope === 'order' ? 'combined tests' : rule.scope}).`,
			kind: 'discount',
			link: '/clinic/discounts'
		});
		await audit(ctx, viewer, id ? 'update_discount' : 'create_discount', 'discountRules', ruleId, describeRule(rule));
		return ruleId;
	}
});

export const remove = mutation({
	args: { token: v.string(), id: v.id('discountRules') },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireRole(ctx, token, ADMIN_ROLES);
		const rule = await ctx.db.get(id);
		if (!rule) return;
		await ctx.db.delete(id);
		await audit(ctx, viewer, 'delete_discount', 'discountRules', id, describeRule(rule));
	}
});
