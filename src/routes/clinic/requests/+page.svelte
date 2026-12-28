<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { Plus } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import OrdersTable from '#lib/components/domain/OrdersTable.svelte';

	const q = useQuery(api.orders.list, () => withToken());
</script>

<svelte:head><title>Test requests · GBridge Clinic</title></svelte:head>

<PageHeader eyebrow="Referrals" title="Test requests" subtitle="Track every patient you referred — from confirmation and payment to certified results.">
	{#snippet actions()}<a href="/clinic/requests/new" class="btn btn-primary"><Plus size={16} /> Refer a patient</a>{/snippet}
</PageHeader>
<OrdersTable rows={q.data ?? []} loading={q.isLoading} base="/clinic/requests" newHref="/clinic/requests/new" showClinic={false} />
