<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import InvoicesTable from '#lib/components/domain/InvoicesTable.svelte';

	const q = useQuery(api.billing.invoices, () => withToken());
</script>

<svelte:head><title>Invoices & payments · GBridge</title></svelte:head>

<PageHeader eyebrow="Billing" title="Invoices & payments" subtitle="Pay securely in the app. A receipt is emailed to you, your clinic and GBridge." />
<InvoicesTable rows={q.data ?? []} loading={q.isLoading} orderBase="/patient/reports" canPay showClinic={false} />
