<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import ReportsTable from '#lib/components/domain/ReportsTable.svelte';

	const q = useQuery(api.reports.list, () => withToken());
</script>

<svelte:head><title>Results · GBridge Clinic</title></svelte:head>

<PageHeader eyebrow="Electronic reporting" title="Certified results" subtitle="Reports certified by GBridge laboratory professionals for your referred patients. Download as PDF or share." />
<ReportsTable rows={q.data ?? []} loading={q.isLoading} orderBase="/clinic/requests" />
