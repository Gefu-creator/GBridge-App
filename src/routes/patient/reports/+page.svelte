<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import OrdersTable from '#lib/components/domain/OrdersTable.svelte';
	import ReportsTable from '#lib/components/domain/ReportsTable.svelte';

	let tab = $state('reports');
	const reports = useQuery(api.reports.list, () => withToken());
	const orders = useQuery(api.orders.list, () => withToken());
</script>

<svelte:head><title>Tests & reports · GBridge</title></svelte:head>

<PageHeader eyebrow="My health" title="Tests & reports" subtitle="Your certified results — view online, download as PDF, or share with your doctor." />
<div class="mb-5"><Tabs bind:value={tab} tabs={[{ id: 'reports', label: 'Certified reports', count: reports.data?.length ?? 0 }, { id: 'all', label: 'All test requests', count: orders.data?.length ?? 0 }]} /></div>
{#if tab === 'reports'}
	<ReportsTable rows={reports.data ?? []} loading={reports.isLoading} orderBase="/patient/reports" showPatient={false} />
{:else}
	<OrdersTable rows={orders.data ?? []} loading={orders.isLoading} base="/patient/reports" showClinic={false} />
{/if}
