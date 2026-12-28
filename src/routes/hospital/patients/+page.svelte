<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { UserPlus } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import PatientsTable from '#lib/components/domain/PatientsTable.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import NewPatientModal from '#lib/components/hospital/NewPatientModal.svelte';

	let search = $state('');
	let debounced = $state('');
	let open = $state(false);
	$effect(() => {
		const s = search;
		const t = setTimeout(() => (debounced = s), 250);
		return () => clearTimeout(t);
	});
	const q = useQuery(api.patients.list, () => withToken({ search: debounced || undefined }));
</script>

<svelte:head><title>Patients · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Medical records" title="Patients" subtitle="One record per patient, shared with the GBridge lab: visits, admissions, prescriptions, results, bills and insurance.">
	{#snippet actions()}<button class="btn btn-primary" onclick={() => (open = true)}><UserPlus size={16} /> Register patient</button>{/snippet}
</PageHeader>

<PatientsTable rows={q.data ?? []} loading={q.isLoading} base="/hospital/patients" bind:search />

<NewPatientModal bind:open oncreated={(p) => goto(`/hospital/patients/${p._id}`)} />
