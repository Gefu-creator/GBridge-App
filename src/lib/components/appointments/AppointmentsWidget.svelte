<script lang="ts">
	import Glyph from '#lib/components/ui/Glyph.svelte';
	import { useQuery } from 'convex-svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { LAB_BOOKING_ROLES } from '#convex/lib/constants.ts';
	import AppointmentCard from './AppointmentCard.svelte';
	import AppointmentForm from './AppointmentForm.svelte';

	/** Dashboard panel: what needs approving, then the next visits. */
	let { side }: { side: 'lab' | 'patient' } = $props();

	const viewer = useViewer();
	const allowed = $derived(side === 'patient' || LAB_BOOKING_ROLES.includes(viewer()?.role));
	const q = useQuery(api.appointments.list, () => (allowed ? withToken() : 'skip'));
	let bookOpen = $state(false);

	const soonest = (a: { scheduledAt: number }, b: { scheduledAt: number }) => a.scheduledAt - b.scheduledAt;
	const waiting = $derived((q.data ?? []).filter((a) => a.canApprove).sort(soonest));
	const next = $derived(
		(q.data ?? []).filter((a) => !a.canApprove && (a.status === 'requested' || a.status === 'confirmed') && a.scheduledAt > Date.now() - 3_600_000).sort(soonest)
	);
	const shown = $derived([...waiting.slice(0, 4), ...next.slice(0, Math.max(0, 4 - waiting.length))]);
</script>

{#if allowed}
	<section class="card card-pad my-6">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="flex items-center gap-2">
				<p class="section-title flex items-center gap-1.5"><Glyph emoji="📅" bare /> Appointments</p>
				{#if waiting.length}<span class="pulse-pill">{waiting.length} waiting for your approval</span>{/if}
			</div>
			<div class="flex items-center gap-3">
				<a href="/{side}/appointments" class="text-sm font-semibold text-brand-600">All →</a>
				<button class="btn btn-primary btn-sm" onclick={() => (bookOpen = true)}>{side === 'lab' ? 'Schedule a patient' : 'Book a visit'}</button>
			</div>
		</div>
		{#if shown.length}
			<div class="mt-4 grid gap-4 xl:grid-cols-2">
				{#each shown as appt (appt._id)}<AppointmentCard {appt} {side} />{/each}
			</div>
		{:else if !q.isLoading}
			<p class="mt-4 text-sm text-slate-500">No visits booked yet.</p>
		{/if}
	</section>
	<AppointmentForm {side} bind:open={bookOpen} />
{/if}
