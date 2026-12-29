<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { page } from '$app/state';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import OrdersTable from '#lib/components/domain/OrdersTable.svelte';

	let tab = $state(page.url.searchParams.get('tab') ?? 'bench');
	const collected = useQuery(api.orders.list, () => withToken({ status: 'sample_collected' }));
	const processing = useQuery(api.orders.list, () => withToken({ status: 'processing' }));
	const certify = useQuery(api.orders.list, () => withToken({ status: 'awaiting_certification' }));
	const done = useQuery(api.orders.list, () => withToken({ status: 'certified' }));
	const delivered = useQuery(api.orders.list, () => withToken({ status: 'delivered', limit: 100 }));
	const bench = $derived([...(processing.data ?? []), ...(collected.data ?? [])]);
	const finished = $derived([...(done.data ?? []), ...(delivered.data ?? [])]);
</script>

<svelte:head><title>Results & reports · GBridge Lab</title></svelte:head>

<PageHeader eyebrow="LIMS" title="Results & reports" info="Workflow: enter results on the bench → a licensed scientist or pathologist certifies → the report PDF with a QR verification code goes to the clinic, the patient’s dashboard, WhatsApp and email." subtitle="Bench worklist, certification queue and electronic report delivery." />

<div class="mb-5">
	<Tabs
		bind:value={tab}
		tabs={[
			{ id: 'bench', label: 'Bench worklist', count: bench.length },
			{ id: 'certify', label: 'Awaiting certification', count: certify.data?.length ?? 0 },
			{ id: 'done', label: 'Certified & delivered', count: finished.length }
		]}
	/>
</div>

{#if tab === 'bench'}
	<OrdersTable rows={bench} loading={processing.isLoading || collected.isLoading} base="/lab/orders" title="Samples in the lab" />
{:else if tab === 'certify'}
	<OrdersTable rows={certify.data ?? []} loading={certify.isLoading} base="/lab/orders" title="Ready for professional certification" />
{:else}
	<OrdersTable rows={finished} loading={done.isLoading} base="/lab/orders" title="Certified reports" />
{/if}
