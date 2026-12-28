<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { Plus } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { SOURCES } from '#convex/lib/constants.ts';
	import PatientsTable from '#lib/components/domain/PatientsTable.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';

	let search = $state('');
	let source = $state('');
	let debounced = $state('');
	$effect(() => {
		const s = search;
		const t = setTimeout(() => (debounced = s), 250);
		return () => clearTimeout(t);
	});
	const q = useQuery(api.patients.list, () => withToken({ search: debounced || undefined, source: source || undefined }));
</script>

<svelte:head><title>Patients · GBridge Lab</title></svelte:head>

<PageHeader eyebrow="Records" title="Patients" subtitle="Partner referrals, manual referrals and walk-ins — every patient with a unique GBridge ID.">
	{#snippet actions()}<a href="/lab/patients/new" class="btn btn-primary"><Plus size={16} /> Register patient</a>{/snippet}
</PageHeader>

<PatientsTable rows={q.data ?? []} loading={q.isLoading} base="/lab/patients" bind:search>
	<select class="input select w-auto py-2 text-sm" bind:value={source}>
		<option value="">All sources</option>
		{#each Object.entries(SOURCES) as [k, l] (k)}<option value={k}>{l}</option>{/each}
	</select>
</PatientsTable>
