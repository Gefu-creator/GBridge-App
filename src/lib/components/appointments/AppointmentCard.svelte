<script lang="ts">
	import Glyph from '#lib/components/ui/Glyph.svelte';
	import { useConvexClient } from 'convex-svelte';
	import type { FunctionReturnType } from 'convex/server';
	import { api } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { LAB_APPOINTMENT_STATUS, LAB_VISIT_TYPES } from '#convex/lib/constants.ts';
	import { time, toLocalInput } from '#lib/utils/format.ts';
	import Badge from '../ui/Badge.svelte';
	import Modal from '../ui/Modal.svelte';
	import Field from '../ui/Field.svelte';

	type Row = FunctionReturnType<typeof api.appointments.list>[number];
	let { appt, side }: { appt: Row; side: 'lab' | 'patient' } = $props();

	const client = useConvexClient();
	const at = $derived(new Date(appt.scheduledAt));
	const kind = $derived(LAB_VISIT_TYPES[appt.type]);
	const status = $derived(LAB_APPOINTMENT_STATUS[appt.status]);
	const past = $derived(appt.scheduledAt <= Date.now());

	let busy = $state(false);
	let moveOpen = $state(false);
	let cancelOpen = $state(false);
	let declining = $state(false);
	let when = $state('');
	let reason = $state('');

	async function run(work: () => Promise<unknown>, message: string) {
		busy = true;
		try {
			await work();
			toast.success(message);
			moveOpen = false;
			cancelOpen = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	const approve = () => run(() => client.mutation(api.appointments.respond, { token: tok(), id: appt._id, accept: true }), 'Appointment confirmed');
	const close = (outcome: 'completed' | 'no_show') =>
		run(() => client.mutation(api.appointments.close, { token: tok(), id: appt._id, outcome }), outcome === 'completed' ? 'Marked as completed' : 'Marked as missed');

	function stop(decline: boolean) {
		declining = decline;
		reason = '';
		cancelOpen = true;
	}
	const confirmStop = () =>
		run(
			() =>
				declining
					? client.mutation(api.appointments.respond, { token: tok(), id: appt._id, accept: false, reason: reason || undefined })
					: client.mutation(api.appointments.cancel, { token: tok(), id: appt._id, reason: reason || undefined }),
			declining ? 'Appointment declined' : 'Appointment cancelled'
		);
	const move = (e: SubmitEvent) => {
		e.preventDefault();
		run(
			() => client.mutation(api.appointments.reschedule, { token: tok(), id: appt._id, scheduledAt: new Date(when).getTime() }),
			'New time sent for approval'
		);
	};
</script>

<article class="card card-hover flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
	<div class="date-3d" aria-hidden="true">
		<span class="text-[10px] font-bold tracking-widest uppercase opacity-90">{at.toLocaleDateString('en-NG', { month: 'short' })}</span>
		<span class="text-3xl leading-none font-extrabold">{at.getDate()}</span>
		<span class="text-[10px] font-semibold opacity-90">{at.toLocaleDateString('en-NG', { weekday: 'short' })}</span>
	</div>
	<div class="min-w-0 flex-1">
		<div class="flex flex-wrap items-center gap-2">
			<h3 class="flex items-center gap-1.5 font-bold text-slate-900"><Glyph emoji={kind.emoji} bare />{kind.label}</h3>
			<Badge tone={status.tone}><Glyph emoji={status.emoji} bare plain /> {status.label}</Badge>
		</div>
		<p class="mt-1 text-sm text-slate-600">
			<Glyph emoji="🕒" bare /> <time datetime={at.toISOString()}>{at.toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, {time(appt.scheduledAt)}</time>
		</p>
		{#if side === 'lab'}<p class="text-sm font-semibold text-slate-800"><Glyph emoji="🧑" bare /> {appt.patientName} <span class="mono text-[11px] font-normal text-slate-500">{appt.patientNo} · {appt.patientPhone}</span></p>{/if}
		{#if appt.testNames.length}<p class="mt-1 text-xs text-slate-500"><Glyph emoji="🧪" bare /> {appt.testNames.join(', ')}</p>{/if}
		{#if appt.notes}<p class="mt-1 text-xs text-slate-500"><Glyph emoji="📝" bare /> {appt.notes}</p>{/if}
		<p class="mt-1 text-[11px] text-slate-400">
			{appt.appointmentNo} · time proposed by {appt.proposedBy === 'lab' ? 'GBridge Lab' : side === 'patient' ? 'you' : 'the patient'}{#if appt.cancelReason} · {appt.cancelReason}{/if}
		</p>
		{#if past && (appt.status === 'requested' || appt.status === 'confirmed')}<p class="mt-1 text-xs font-semibold text-amber-600"><Glyph emoji="⚠" bare plain /> This time has passed.</p>{/if}

		{#if appt.canChange || appt.canClose}
			<div class="mt-3 flex flex-wrap gap-2">
				{#if appt.canApprove && !past}
					<button class="btn btn-success btn-sm" disabled={busy} onclick={approve}><Glyph emoji="✅" bare plain /> Approve</button>
					<button class="btn btn-outline btn-sm" disabled={busy} onclick={() => stop(true)}>Decline</button>
				{/if}
				{#if appt.canConfirmForPatient && !past}
					<button class="btn btn-success btn-sm" disabled={busy} onclick={approve} title="This patient has no portal login"><Glyph emoji="📞" bare plain /> Patient confirmed by phone</button>
				{/if}
				{#if appt.canClose}
					<button class="btn btn-success btn-sm" disabled={busy} onclick={() => close('completed')}><Glyph emoji="🎉" bare plain /> Completed</button>
					<button class="btn btn-outline btn-sm" disabled={busy} onclick={() => close('no_show')}><Glyph emoji="🚫" bare /> Missed</button>
				{/if}
				{#if appt.canChange}
					<button class="btn btn-outline btn-sm" disabled={busy} onclick={() => ((when = toLocalInput(Math.max(appt.scheduledAt, Date.now()))), (moveOpen = true))}><Glyph emoji="🔁" bare /> New time</button>
					{#if !appt.canApprove}<button class="btn btn-ghost btn-sm text-rose-600" disabled={busy} onclick={() => stop(false)}>Cancel</button>{/if}
				{/if}
			</div>
		{/if}
	</div>
</article>

<Modal bind:open={moveOpen} size="sm" title="Propose a new time" subtitle="{side === 'lab' ? 'The patient' : 'The lab'} has to approve it.">
	<form id="move-{appt._id}" onsubmit={move}>
		<Field label="Date and time" required><input class="input" type="datetime-local" min={toLocalInput(Date.now())} bind:value={when} required /></Field>
	</form>
	{#snippet footer()}
		<button class="btn btn-outline" type="button" onclick={() => (moveOpen = false)}>Close</button>
		<button class="btn btn-primary" form="move-{appt._id}" disabled={busy}>Send new time</button>
	{/snippet}
</Modal>

<Modal bind:open={cancelOpen} size="sm" title={declining ? 'Decline this appointment?' : 'Cancel this appointment?'}>
	<Field label="Reason (optional)" hint="{side === 'lab' ? 'The patient' : 'The lab'} will see this."><input class="input" bind:value={reason} /></Field>
	{#snippet footer()}
		<button class="btn btn-outline" type="button" onclick={() => (cancelOpen = false)}>Keep it</button>
		<button class="btn btn-danger" disabled={busy} onclick={confirmStop}>{declining ? 'Decline' : 'Cancel appointment'}</button>
	{/snippet}
</Modal>
