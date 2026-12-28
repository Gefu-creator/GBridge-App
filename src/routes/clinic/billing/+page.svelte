<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { naira } from '#lib/utils/format.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import InvoicesTable from '#lib/components/domain/InvoicesTable.svelte';

	const q = useQuery(api.billing.invoices, () => withToken());
	const rows = $derived(q.data ?? []);
</script>

<svelte:head><title>Billing · GBridge Clinic</title></svelte:head>

<PageHeader eyebrow="Finance" title="Invoices & payments" subtitle="Invoices for your referrals, with partner discounts itemised. Pay online or share the link with the patient." />
<div class="mb-6 grid gap-4 sm:grid-cols-3">
	<StatCard label="Total invoiced" value={naira(rows.reduce((s, r) => s + r.total, 0), 0)} tone="brand" />
	<StatCard label="Outstanding" value={naira(rows.filter((r) => r.status !== 'void').reduce((s, r) => s + r.total - r.amountPaid, 0), 0)} tone="rose" />
	<StatCard label="Discounts applied" value={naira(rows.reduce((s, r) => s + r.discount, 0), 0)} tone="emerald" />
</div>
<InvoicesTable {rows} loading={q.isLoading} orderBase="/clinic/requests" canPay showClinic={false} />
