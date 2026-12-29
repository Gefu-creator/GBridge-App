<script lang="ts">
	import Glyph from '#lib/components/ui/Glyph.svelte';
	import { useQuery } from 'convex-svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { LAB_BOOKING_ROLES } from '#convex/lib/constants.ts';
	import PageHeader from '../ui/PageHeader.svelte';
	import Tabs from '../ui/Tabs.svelte';
	import SearchInput from '../ui/SearchInput.svelte';
	import Loading from '../ui/Loading.svelte';
	import EmptyState from '../ui/EmptyState.svelte';
	import AppointmentCard from './AppointmentCard.svelte';
	import AppointmentForm from './AppointmentForm.svelte';

	let { side }: { side: 'lab' | 'patient' } = $props();

	const viewer = useViewer();
	const canBook = $derived(side === 'patient' || LAB_BOOKING_ROLES.includes(viewer()?.role));
	const q = useQuery(api.appointments.list, () => withToken());

	let tab = $state('');
	let term = $state('');
	let bookOpen = $state(false);

	const rows = $derived(
		(q.data ?? []).filter((a) => !term || `${a.patientName} ${a.patientNo} ${a.appointmentNo}`.toLowerCase().includes(term.toLowerCase()))
	);
	const isOpen = (s: string) => s === 'requested' || s === 'confirmed';
	const groups = $derived({
		approve: rows.filter((a) => a.canApprove).sort((a, b) => a.scheduledAt - b.scheduledAt),
		upcoming: rows.filter((a) => isOpen(a.status) && !a.canApprove).sort((a, b) => a.scheduledAt - b.scheduledAt),
		history: rows.filter((a) => !isOpen(a.status))
	});
	// Land on whatever is waiting for this person, until they pick a tab themselves.
	const current = $derived((tab || (groups.approve.length ? 'approve' : 'upcoming')) as keyof typeof groups);
	const tabs = $derived([
		{ id: 'approve', emoji: '⏳', label: 'Needs your approval', count: groups.approve.length },
		{ id: 'upcoming', emoji: '📅', label: 'Upcoming', count: groups.upcoming.length },
		{ id: 'history', emoji: '🗂', label: 'History', count: groups.history.length }
	]);
</script>

<svelte:head><title>Appointments · GBridge</title></svelte:head>

<PageHeader
	eyebrow={side === 'lab' ? 'Laboratory' : 'My care'}
	title="Appointments"
	info={side === 'lab' ? 'A patient’s booking waits for your approval; a time you schedule waits for the patient’s. Both sides are notified at every step, and the workflow sends a reminder the day before.' : 'Your booking waits for the lab to approve it; a time the lab proposes waits for you. You are notified at every step, and reminded the day before.'}
	subtitle={side === 'lab' ? 'Schedule patients and approve the visits they ask for.' : 'Book a visit and approve times the lab proposes for you.'}
>
	{#snippet actions()}{#if canBook}<button class="btn btn-primary" onclick={() => (bookOpen = true)}><Glyph emoji="📅" bare plain /> {side === 'lab' ? 'Schedule a patient' : 'Book appointment'}</button>{/if}{/snippet}
</PageHeader>

{#if side === 'lab'}<SearchInput bind:value={term} placeholder="Search by patient or appointment number…" class="mb-4 sm:w-96" />{/if}
<Tabs {tabs} bind:value={() => current, (v) => (tab = v)} />

{#if q.isLoading}
	<Loading rows={4} />
{:else if groups[current].length === 0}
	<EmptyState
		emoji={current === 'approve' ? '🎉' : '📅'}
		title={current === 'approve' ? 'Nothing waiting for you' : current === 'upcoming' ? 'No upcoming appointments' : 'No past appointments'}
		body={current === 'upcoming' && canBook ? 'Use the button above to pick a date and time.' : undefined}
	/>
{:else}
	<div class="mt-4 grid gap-4 xl:grid-cols-2">
		{#each groups[current] as appt (appt._id)}<AppointmentCard {appt} {side} />{/each}
	</div>
{/if}

{#if canBook}<AppointmentForm {side} bind:open={bookOpen} />{/if}
