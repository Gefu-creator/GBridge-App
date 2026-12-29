<script lang="ts">
	import Glyph from '#lib/components/ui/Glyph.svelte';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { LAB_VISIT_TYPES } from '#convex/lib/constants.ts';
	import { toLocalInput } from '#lib/utils/format.ts';
	import Modal from '../ui/Modal.svelte';
	import Field from '../ui/Field.svelte';
	import TestPicker from '../domain/TestPicker.svelte';
	import PatientPicker, { type PickedPatient } from '../domain/PatientPicker.svelte';

	/** Books a visit to the diagnostic centre: a patient for themselves, or the lab for a patient. */
	let { side, open = $bindable(false) }: { side: 'lab' | 'patient'; open?: boolean } = $props();

	const client = useConvexClient();
	const catalog = useQuery(api.catalog.list, {});

	let patient = $state<PickedPatient | null>(null);
	let type = $state<keyof typeof LAB_VISIT_TYPES>('sample_collection');
	let when = $state('');
	let testIds = $state<string[]>([]);
	let notes = $state('');
	let busy = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (side === 'lab' && !patient) return toast.error('Select the patient.');
		busy = true;
		try {
			const res = await client.mutation(api.appointments.book, {
				token: tok(),
				patientId: side === 'lab' ? (patient!._id as Id<'patients'>) : undefined,
				testIds: testIds as Id<'tests'>[],
				type,
				scheduledAt: new Date(when).getTime(),
				notes: notes || undefined
			});
			toast.success(
				side === 'lab' ? 'Patient scheduled' : 'Request sent',
				`${res.appointmentNo} · ${side === 'lab' ? 'the patient has been asked to approve it.' : 'the lab will confirm it shortly.'}`
			);
			patient = null;
			when = '';
			testIds = [];
			notes = '';
			open = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<Modal bind:open size="lg" title={side === 'lab' ? 'Schedule a patient' : 'Book an appointment'} subtitle={side === 'lab' ? 'The patient approves the time from their dashboard.' : 'Pick a time that suits you. The lab approves it from theirs.'}>
	<form id="appt-form" class="space-y-5" onsubmit={submit}>
		{#if side === 'lab'}
			<div><span class="label">Patient <span class="text-rose-500">*</span></span><PatientPicker bind:value={patient} /></div>
		{/if}
		<fieldset>
			<legend class="label">What is the visit for?</legend>
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
				{#each Object.entries(LAB_VISIT_TYPES) as [key, v] (key)}
					<label class="choice-3d {type === key ? 'choice-3d-on' : ''}">
						<input type="radio" class="sr-only" name="visit-type" value={key} bind:group={type} />
						<Glyph emoji={v.emoji} size="md" />
						<span class="text-xs font-semibold text-slate-700">{v.label}</span>
					</label>
				{/each}
			</div>
		</fieldset>
		<Field label="Date and time" required><input class="input" type="datetime-local" min={toLocalInput(Date.now())} bind:value={when} required /></Field>
		<div>
			<span class="label">Tests (optional)</span>
			<TestPicker tests={catalog.data ?? []} bind:selected={testIds} />
		</div>
		<Field label="Notes"><textarea class="input" rows="2" bind:value={notes} placeholder="Anything we should know, e.g. fasting, mobility needs"></textarea></Field>
	</form>
	{#snippet footer()}
		<button class="btn btn-outline" type="button" onclick={() => (open = false)}>Close</button>
		<button class="btn btn-primary" form="appt-form" disabled={busy}>{side === 'lab' ? 'Schedule patient' : 'Request appointment'}</button>
	{/snippet}
</Modal>
