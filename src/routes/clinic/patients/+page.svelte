<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { Plus } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import PatientsTable from '#lib/components/domain/PatientsTable.svelte';

	let search = $state('');
	let debounced = $state('');
	$effect(() => {
		const s = search;
		const t = setTimeout(() => (debounced = s), 250);
		return () => clearTimeout(t);
	});
	const q = useQuery(api.patients.list, () => withToken({ search: debounced || undefined }));
</script>

<svelte:head><title>Patients · GBridge Clinic</title></svelte:head>

<PageHeader eyebrow="Records" title="Patients" subtitle="Patients registered by your clinic, each with a unique GBridge patient ID.">
	{#snippet actions()}<a href="/clinic/patients/new" class="btn btn-primary"><Plus size={16} /> Register patient</a>{/snippet}
</PageHeader>
<PatientsTable rows={q.data ?? []} loading={q.isLoading} base="/clinic/patients" bind:search showClinic={false} />
