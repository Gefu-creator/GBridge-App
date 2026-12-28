<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import { api } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { blankPatient, compact } from '#lib/forms.ts';
	import Modal from '../ui/Modal.svelte';
	import PatientFields from '../domain/PatientFields.svelte';
	import type { PickedPatient } from '../domain/PatientPicker.svelte';

	let { open = $bindable(false), oncreated }: { open?: boolean; oncreated: (p: PickedPatient) => void } = $props();
	const client = useConvexClient();
	let form = $state(blankPatient());
	let busy = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			const res = await client.mutation(api.patients.create, { token: tok(), ...compact(form) });
			toast.success('Patient registered', `Hospital number ${res.patientNo}`);
			oncreated({ _id: res.id, patientNo: res.patientNo, name: `${form.firstName} ${form.lastName}`, gender: form.gender, dob: form.dob, phone: form.phone, email: form.email || undefined, source: 'hospital' });
			form = blankPatient();
			open = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<Modal bind:open title="Register new patient" subtitle="Creates a permanent record with a unique GBridge number shared by the hospital and the lab." size="lg">
	<form id="new-patient" onsubmit={submit}><PatientFields bind:value={form} compact /></form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button><button class="btn btn-primary" form="new-patient" disabled={busy}>Register patient</button>{/snippet}
</Modal>
