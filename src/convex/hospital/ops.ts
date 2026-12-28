import { ConvexError, v } from 'convex/values';
import { mutation, query } from '../_generated/server';
import { ROLES, type Role } from '../lib/constants';
import { H_ADMIN, SHIFT_TYPES } from '../lib/hospital';
import { audit, requireHospital } from '../lib/server';
import { patientBrief } from '../lib/hospitalServer';

/* ------------------------------------------------------------------ */
/* Task management                                                     */
/* ------------------------------------------------------------------ */

export const tasks = query({
	args: { token: v.string(), mine: v.optional(v.boolean()) },
	handler: async (ctx, { token, mine }) => {
		const viewer = await requireHospital(ctx, token);
		const rows = mine
			? await ctx.db.query('tasks').withIndex('by_assignee', (q) => q.eq('assigneeId', viewer._id)).order('desc').collect()
			: await ctx.db.query('tasks').order('desc').take(500);
		return Promise.all(rows.map(async (t) => ({ ...t, patientName: t.patientId ? (await patientBrief(ctx, t.patientId)).patientName : undefined })));
	}
});

export const saveTask = mutation({
	args: {
		token: v.string(),
		id: v.optional(v.id('tasks')),
		title: v.string(),
		description: v.optional(v.string()),
		assigneeId: v.optional(v.id('users')),
		department: v.optional(v.string()),
		priority: v.union(v.literal('low'), v.literal('normal'), v.literal('high'), v.literal('urgent')),
		dueAt: v.optional(v.number()),
		patientId: v.optional(v.id('patients'))
	},
	handler: async (ctx, { token, id, assigneeId, ...t }) => {
		const viewer = await requireHospital(ctx, token);
		if (!t.title.trim()) throw new ConvexError('Give the task a title.');
		const assignee = assigneeId ? await ctx.db.get(assigneeId) : null;
		const doc = { ...t, title: t.title.trim(), assigneeId: assignee?._id, assigneeName: assignee?.name };
		if (id) await ctx.db.patch(id, doc);
		else {
			id = await ctx.db.insert('tasks', { ...doc, status: 'todo', createdBy: viewer._id, createdByName: viewer.name });
			if (assignee && assignee._id !== viewer._id)
				await ctx.db.insert('notifications', { userId: assignee._id, read: false, kind: 'task', title: `New task${t.priority === 'urgent' ? ' (urgent)' : ''}`, body: `${t.title} — from ${viewer.name}`, link: '/hospital/tasks' });
		}
		return id;
	}
});

export const setTaskStatus = mutation({
	args: { token: v.string(), id: v.id('tasks'), status: v.union(v.literal('todo'), v.literal('in_progress'), v.literal('done'), v.literal('cancelled')) },
	handler: async (ctx, { token, id, status }) => {
		await requireHospital(ctx, token);
		const t = await ctx.db.get(id);
		if (!t) throw new ConvexError('Task not found.');
		await ctx.db.patch(id, { status, completedAt: status === 'done' ? Date.now() : undefined });
	}
});

/* ------------------------------------------------------------------ */
/* e-Shift: duty roster                                                */
/* ------------------------------------------------------------------ */

export const roster = query({
	args: { token: v.string(), from: v.string(), to: v.string() },
	handler: async (ctx, { token, from, to }) => {
		await requireHospital(ctx, token);
		return ctx.db
			.query('shifts')
			.withIndex('by_date', (q) => q.gte('date', from).lte('date', to))
			.collect();
	}
});

export const assignShift = mutation({
	args: {
		token: v.string(),
		staffId: v.id('users'),
		dates: v.array(v.string()),
		shift: v.union(v.literal('morning'), v.literal('afternoon'), v.literal('night'), v.literal('on_call')),
		department: v.string(),
		note: v.optional(v.string())
	},
	handler: async (ctx, { token, staffId, dates, shift, department, note }) => {
		const viewer = await requireHospital(ctx, token, [...H_ADMIN, 'nurse']);
		const staff = await ctx.db.get(staffId);
		if (!staff) throw new ConvexError('Staff member not found.');
		if (!dates.length) throw new ConvexError('Pick at least one day.');
		let added = 0;
		for (const date of dates) {
			const existing = (await ctx.db.query('shifts').withIndex('by_date', (q) => q.eq('date', date)).collect()).find((s) => s.staffId === staffId);
			if (existing) {
				if (existing.status === 'scheduled') await ctx.db.patch(existing._id, { shift, department, note });
				continue;
			}
			await ctx.db.insert('shifts', { staffId, staffName: staff.name, staffRole: ROLES[staff.role as Role], department, date, shift, status: 'scheduled', note });
			added++;
		}
		await ctx.db.insert('notifications', {
			userId: staffId,
			read: false,
			kind: 'shift',
			title: 'Duty roster updated',
			body: `${SHIFT_TYPES[shift].label} shift (${SHIFT_TYPES[shift].hours}) on ${dates.join(', ')}`,
			link: '/hospital/shifts'
		});
		await audit(ctx, viewer, 'assign_shift', 'shifts', staffId, `${staff.name} ${shift} × ${dates.length}`);
		return added;
	}
});

export const removeShift = mutation({
	args: { token: v.string(), id: v.id('shifts') },
	handler: async (ctx, { token, id }) => {
		await requireHospital(ctx, token, [...H_ADMIN, 'nurse']);
		const s = await ctx.db.get(id);
		if (!s) return;
		if (s.status !== 'scheduled') throw new ConvexError('Only shifts that have not started can be removed.');
		await ctx.db.delete(id);
	}
});

/** Staff clock in / out of their own shift; admins can mark absence. */
export const clock = mutation({
	args: { token: v.string(), id: v.id('shifts'), action: v.union(v.literal('in'), v.literal('out'), v.literal('absent')) },
	handler: async (ctx, { token, id, action }) => {
		const viewer = await requireHospital(ctx, token);
		const s = await ctx.db.get(id);
		if (!s) throw new ConvexError('Shift not found.');
		const admin = ['super_admin', 'hospital_admin'].includes(viewer.role);
		if (action === 'absent') {
			if (!admin) throw new ConvexError('Only the Medical Director can mark absence.');
			await ctx.db.patch(id, { status: 'absent' });
			return;
		}
		if (s.staffId !== viewer._id && !admin) throw new ConvexError('You can only clock in to your own shift.');
		if (action === 'in') {
			if (s.status !== 'scheduled') throw new ConvexError('This shift has already started.');
			await ctx.db.patch(id, { status: 'checked_in', checkInAt: Date.now() });
		} else {
			if (s.status !== 'checked_in') throw new ConvexError('Clock in first.');
			await ctx.db.patch(id, { status: 'completed', checkOutAt: Date.now() });
		}
	}
});
