import { ConvexError, v } from 'convex/values';
import type { FunctionReference } from 'convex/server';
import { internalAction, internalMutation, internalQuery, mutation, query, type MutationCtx } from './_generated/server';
import { refreshLabSnapshot } from './lib/snapshots';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { ADMIN_ROLES } from './lib/constants';
import { audit, naira, notifyLab, notifyPatient, queueMessage, requireRole, type Viewer } from './lib/server';
import { STEPS, WORKFLOWS, type StepName, type WorkflowName } from './lib/workflows';
import { whenText } from './appointments';

/**
 * GBridge workflow manager. Built on Convex's own scheduler and crons (see crons.ts) with a run
 * ledger in `workflowRuns`, so every run, scheduled or started from the admin screen, is visible
 * live with per-step results. Each step is its own mutation: one transaction, bounded reads, and a
 * failure in one step never undoes or blocks the others.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const BATCH = 200;
const AUTOMATION = 'GBridge automation';
const FRONT_DESK = ['super_admin', 'lab_admin', 'receptionist'] as const;
const FINANCE = ['super_admin', 'lab_admin', 'accountant'] as const;

const workflowV = v.union(...(Object.keys(WORKFLOWS) as WorkflowName[]).map((w) => v.literal(w)));
const lagosToday = (now = Date.now()) => new Date(now + HOUR).toISOString().slice(0, 10);
type StepResult = { affected: number; detail: string };

// ── Starting runs ───────────────────────────────────────────────
async function startRun(ctx: MutationCtx, workflow: WorkflowName, trigger: 'schedule' | 'manual', actor?: Viewer) {
	const recent = await ctx.db
		.query('workflowRuns')
		.withIndex('by_workflow', (q) => q.eq('workflow', workflow).gt('startedAt', Date.now() - 15 * MINUTE))
		.take(10);
	if (recent.some((r) => r.status === 'queued' || r.status === 'running')) {
		if (trigger === 'manual') throw new ConvexError('This workflow is already running. Wait for it to finish.');
		return null;
	}
	const runId = await ctx.db.insert('workflowRuns', {
		workflow,
		trigger,
		triggeredBy: actor?._id,
		triggeredByName: actor?.name ?? AUTOMATION,
		status: 'queued',
		startedAt: Date.now(),
		steps: WORKFLOWS[workflow].steps.map((name) => ({ name, status: 'pending' as const }))
	});
	await ctx.scheduler.runAfter(0, internal.workflows.execute, { runId });
	return runId;
}

/** Called by crons.ts. */
export const scheduled = internalMutation({
	args: { workflow: workflowV },
	handler: async (ctx, { workflow }) => {
		await startRun(ctx, workflow, 'schedule');
	}
});

/** "Run now" from the admin screen: starts one workflow, or all of them, immediately. */
export const runNow = mutation({
	args: { token: v.string(), workflow: v.optional(workflowV) },
	handler: async (ctx, { token, workflow }) => {
		const viewer = await requireRole(ctx, token, ADMIN_ROLES);
		const names = workflow ? [workflow] : (Object.keys(WORKFLOWS) as WorkflowName[]);
		const started: Id<'workflowRuns'>[] = [];
		for (const name of names) {
			const id = await startRun(ctx, name, 'manual', viewer).catch((e) => {
				if (workflow) throw e;
				return null;
			});
			if (id) started.push(id);
		}
		await audit(ctx, viewer, 'run_workflow', 'workflowRuns', started[0], workflow ? WORKFLOWS[workflow].label : 'All workflows');
		return started;
	}
});

// ── Running ─────────────────────────────────────────────────────
export const getRun = internalQuery({
	args: { runId: v.id('workflowRuns') },
	handler: (ctx, { runId }) => ctx.db.get('workflowRuns', runId)
});

export const markStep = internalMutation({
	args: {
		runId: v.id('workflowRuns'),
		index: v.number(),
		status: v.union(v.literal('running'), v.literal('succeeded'), v.literal('failed')),
		affected: v.optional(v.number()),
		detail: v.optional(v.string()),
		error: v.optional(v.string())
	},
	handler: async (ctx, { runId, index, status, affected, detail, error }) => {
		const run = await ctx.db.get('workflowRuns', runId);
		if (!run) return;
		const steps = run.steps.map((s, i) =>
			i !== index ? s : status === 'running' ? { ...s, status, startedAt: Date.now() } : { ...s, status, finishedAt: Date.now(), affected, detail, error }
		);
		await ctx.db.patch('workflowRuns', runId, { steps, status: 'running' });
	}
});

export const finishRun = internalMutation({
	args: { runId: v.id('workflowRuns') },
	handler: async (ctx, { runId }) => {
		const run = await ctx.db.get('workflowRuns', runId);
		if (!run) return;
		const failed = run.steps.filter((s) => s.status === 'failed').length;
		const status = failed === 0 ? 'succeeded' : failed === run.steps.length ? 'failed' : 'partial';
		await ctx.db.patch('workflowRuns', runId, { status, finishedAt: Date.now() });
	}
});

const STEP_FN: Record<StepName, FunctionReference<'mutation', 'internal', Record<string, never>, StepResult>> = {
	appointment_reminders: internal.workflows.appointmentReminders,
	expire_requests: internal.workflows.expireRequests,
	retry_messages: internal.workflows.retryMessages,
	expire_offers: internal.workflows.expireOffers,
	overdue_invoices: internal.workflows.overdueInvoices,
	appointment_followup: internal.workflows.appointmentFollowup,
	refresh_figures: internal.workflows.refreshFigures,
	cleanup_auth: internal.workflows.cleanupAuth
};

/** Runs the steps one after another; each is its own transaction so one failure never undoes the rest. */
export const execute = internalAction({
	args: { runId: v.id('workflowRuns') },
	handler: async (ctx, { runId }) => {
		const run = await ctx.runQuery(internal.workflows.getRun, { runId });
		if (!run || run.status !== 'queued') return;
		for (const [index, step] of run.steps.entries()) {
			await ctx.runMutation(internal.workflows.markStep, { runId, index, status: 'running' });
			try {
				const res = await ctx.runMutation(STEP_FN[step.name as StepName], {});
				await ctx.runMutation(internal.workflows.markStep, { runId, index, status: 'succeeded', affected: res.affected, detail: res.detail });
			} catch (e) {
				const error = e instanceof Error ? e.message.slice(0, 300) : 'Step failed';
				await ctx.runMutation(internal.workflows.markStep, { runId, index, status: 'failed', error });
			}
		}
		await ctx.runMutation(internal.workflows.finishRun, { runId });
	}
});

// ── Steps ───────────────────────────────────────────────────────
export const appointmentReminders = internalMutation({
	args: {},
	handler: async (ctx): Promise<StepResult> => {
		const now = Date.now();
		const due = await ctx.db
			.query('labAppointments')
			.withIndex('by_status', (q) => q.eq('status', 'confirmed').gt('scheduledAt', now).lte('scheduledAt', now + DAY))
			.take(BATCH);
		let reminded = 0;
		for (const a of due) {
			if (a.remindedAt) continue;
			const title = 'Appointment reminder';
			const body = `Your ${a.type.replace(/_/g, ' ')} appointment ${a.appointmentNo} is on ${whenText(a.scheduledAt)}.`;
			await notifyPatient(ctx, a.patientId, { title, body, kind: 'appointment', link: '/patient/appointments' });
			const patient = await ctx.db.get('patients', a.patientId);
			if (patient?.consentToMessaging) {
				await queueMessage(ctx, { channel: 'email', to: patient.email, subject: `GBridge: ${title}`, body, kind: 'appointment' });
				await queueMessage(ctx, { channel: 'whatsapp', to: patient.whatsapp || patient.phone, subject: `GBridge: ${title}`, body, kind: 'appointment' });
			}
			await ctx.db.patch('labAppointments', a._id, { remindedAt: now, history: [...a.history, { at: now, by: AUTOMATION, action: 'reminded' }] });
			reminded++;
		}
		return { affected: reminded, detail: reminded ? `${reminded} patient(s) reminded` : 'No reminders due' };
	}
});

export const expireRequests = internalMutation({
	args: {},
	handler: async (ctx): Promise<StepResult> => {
		const now = Date.now();
		const stale = await ctx.db
			.query('labAppointments')
			.withIndex('by_status', (q) => q.eq('status', 'requested').lt('scheduledAt', now))
			.take(BATCH);
		for (const a of stale) {
			const reason = 'The requested time passed before it was approved.';
			await ctx.db.patch('labAppointments', a._id, { status: 'cancelled', cancelReason: reason, history: [...a.history, { at: now, by: AUTOMATION, action: 'expired', note: reason }] });
			const body = `${a.appointmentNo} for ${whenText(a.scheduledAt)} was not approved in time. Please book a new time.`;
			await notifyPatient(ctx, a.patientId, { title: 'Appointment request expired', body, kind: 'appointment', link: '/patient/appointments' });
			await notifyLab(ctx, { title: 'Appointment request expired', body, kind: 'appointment', link: '/lab/appointments' }, [...FRONT_DESK]);
		}
		return { affected: stale.length, detail: stale.length ? `${stale.length} expired request(s) cancelled` : 'Nothing expired' };
	}
});

export const retryMessages = internalMutation({
	args: {},
	handler: async (ctx): Promise<StepResult> => {
		const stuck = await ctx.db
			.query('messages')
			.withIndex('by_status', (q) => q.eq('status', 'queued').lt('_creationTime', Date.now() - 10 * MINUTE))
			.take(50);
		for (const m of stuck) await ctx.scheduler.runAfter(0, internal.messaging.dispatch, { messageId: m._id });
		return { affected: stuck.length, detail: stuck.length ? `${stuck.length} message(s) re-sent` : 'No stuck messages' };
	}
});

export const expireOffers = internalMutation({
	args: {},
	handler: async (ctx): Promise<StepResult> => {
		const today = lagosToday();
		const tests = await ctx.db.query('tests').take(1000);
		let cleared = 0;
		for (const t of tests) {
			if (!t.discountType || !t.discountUntil || t.discountUntil >= today) continue;
			await ctx.db.patch('tests', t._id, { discountType: undefined, discountValue: undefined, discountUntil: undefined, discountLabel: undefined, priceUpdatedAt: Date.now() });
			cleared++;
		}
		return { affected: cleared, detail: cleared ? `${cleared} expired offer(s) removed` : 'No expired offers' };
	}
});

export const overdueInvoices = internalMutation({
	args: {},
	handler: async (ctx): Promise<StepResult> => {
		const today = lagosToday();
		let count = 0;
		let owed = 0;
		for (const status of ['unpaid', 'partial'] as const) {
			const open = await ctx.db
				.query('invoices')
				.withIndex('by_status', (q) => q.eq('status', status))
				.take(1000);
			for (const inv of open) {
				if (inv.dueDate >= today) continue;
				count++;
				owed += Math.max(0, inv.total - inv.amountPaid);
			}
		}
		if (count) {
			await notifyLab(
				ctx,
				{ title: 'Overdue invoices', body: `${count} invoice(s) are past their due date, ${naira(owed)} outstanding.`, kind: 'billing', link: '/lab/billing' },
				[...FINANCE]
			);
		}
		return { affected: count, detail: count ? `${count} overdue, ${naira(owed)} outstanding` : 'No overdue invoices' };
	}
});

export const appointmentFollowup = internalMutation({
	args: {},
	handler: async (ctx): Promise<StepResult> => {
		const cutoff = Date.now() - 12 * HOUR;
		const past = await ctx.db
			.query('labAppointments')
			.withIndex('by_status', (q) => q.eq('status', 'confirmed').lt('scheduledAt', cutoff))
			.take(BATCH);
		if (past.length) {
			await notifyLab(
				ctx,
				{ title: 'Appointments need an outcome', body: `${past.length} past appointment(s) are still open. Mark each one completed or no-show.`, kind: 'appointment', link: '/lab/appointments' },
				[...FRONT_DESK]
			);
		}
		return { affected: past.length, detail: past.length ? `${past.length} appointment(s) flagged` : 'All past appointments have an outcome' };
	}
});

export const refreshFigures = internalMutation({
	args: {},
	handler: async (ctx): Promise<StepResult> => {
		await refreshLabSnapshot(ctx, 0);
		return { affected: 1, detail: 'Lab overview and partner-clinic totals recalculated' };
	}
});

export const cleanupAuth = internalMutation({
	args: {},
	handler: async (ctx): Promise<StepResult> => {
		const now = Date.now();
		let removed = 0;
		const sessions = await ctx.db.query('sessions').withIndex('by_expires', (q) => q.lt('expiresAt', now)).take(BATCH);
		for (const s of sessions) await ctx.db.delete('sessions', s._id);
		removed += sessions.length;
		// Reset links are kept a day past expiry so the per-hour reset cap in auth.ts still sees them.
		const resets = await ctx.db.query('passwordResets').withIndex('by_expires', (q) => q.lt('expiresAt', now - DAY)).take(BATCH);
		for (const r of resets) await ctx.db.delete('passwordResets', r._id);
		removed += resets.length;
		const challenges = await ctx.db.query('loginChallenges').withIndex('by_expires', (q) => q.lt('expiresAt', now)).take(BATCH);
		for (const c of challenges) await ctx.db.delete('loginChallenges', c._id);
		removed += challenges.length;
		const throttles = await ctx.db.query('signInThrottle').withIndex('by_updated', (q) => q.lt('updatedAt', now - DAY)).take(BATCH);
		let unlockedCounters = 0;
		for (const th of throttles) {
			if (th.lockedUntil && th.lockedUntil > now) continue;
			await ctx.db.delete('signInThrottle', th._id);
			unlockedCounters++;
		}
		removed += unlockedCounters;
		const oldRuns = await ctx.db.query('workflowRuns').withIndex('by_started', (q) => q.lt('startedAt', now - 90 * DAY)).take(BATCH);
		for (const r of oldRuns) await ctx.db.delete('workflowRuns', r._id);
		removed += oldRuns.length;
		return {
			affected: removed,
			detail: `${sessions.length} session(s), ${resets.length} reset link(s), ${challenges.length} challenge(s), ${unlockedCounters} lockout counter(s), ${oldRuns.length} old run(s) removed`
		};
	}
});

// ── Admin screen ────────────────────────────────────────────────
export const overview = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireRole(ctx, token, ADMIN_ROLES);
		const runs = await ctx.db.query('workflowRuns').withIndex('by_started').order('desc').take(40);
		const workflows = await Promise.all(
			(Object.keys(WORKFLOWS) as WorkflowName[]).map(async (name) => {
				const last = await ctx.db
					.query('workflowRuns')
					.withIndex('by_workflow', (q) => q.eq('workflow', name))
					.order('desc')
					.first();
				return { name, ...WORKFLOWS[name], steps: WORKFLOWS[name].steps.map((s) => ({ name: s, ...STEPS[s] })), last };
			})
		);
		return { workflows, runs };
	}
});

