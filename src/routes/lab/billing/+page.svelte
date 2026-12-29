<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { CreditCard, Receipt, TrendingUp, Wallet } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { dateTime, naira } from '#lib/utils/format.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import InvoicesTable from '#lib/components/domain/InvoicesTable.svelte';

	const inv = useQuery(api.billing.invoices, () => withToken());
	const pay = useQuery(api.billing.payments, () => withToken());
	let tab = $state('invoices');
	const rows = $derived(inv.data ?? []);
	const totals = $derived({
		billed: rows.filter((r) => r.status !== 'void').reduce((s, r) => s + r.total, 0),
		paid: rows.reduce((s, r) => s + r.amountPaid, 0),
		outstanding: rows.filter((r) => r.status !== 'void').reduce((s, r) => s + (r.total - r.amountPaid), 0),
		discount: rows.reduce((s, r) => s + r.discount, 0)
	});
	const chanTone: Record<string, string> = { in_app: 'green', payment_link: 'sky', front_desk: 'amber' };
</script>

<svelte:head><title>Billing & payments · GBridge Lab</title></svelte:head>

<PageHeader eyebrow="Finance" title="Billing & payments" info="Confirming a request raises its invoice and a payment link. Payments by cash, POS, transfer, USSD or online are recorded here and a receipt is sent automatically." subtitle="Invoices raised on confirmation, payment links, and every payment received across channels." />

<div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
	<StatCard label="Total invoiced" value={naira(totals.billed, 0)} icon={Receipt} tone="brand" />
	<StatCard label="Collected" value={naira(totals.paid, 0)} icon={Wallet} tone="emerald" />
	<StatCard label="Outstanding" value={naira(totals.outstanding, 0)} icon={CreditCard} tone="rose" />
	<StatCard label="Discounts given" value={naira(totals.discount, 0)} icon={TrendingUp} tone="green" />
</div>

<div class="mb-5"><Tabs bind:value={tab} tabs={[{ id: 'invoices', label: 'Invoices', count: rows.length }, { id: 'payments', label: 'Payments', count: pay.data?.length ?? 0 }]} /></div>

{#if tab === 'invoices'}
	<InvoicesTable {rows} loading={inv.isLoading} orderBase="/lab/orders" />
{:else}
	<div class="card overflow-x-auto">
		{#if pay.isLoading}
			<Loading rows={5} />
		{:else}
			<table class="table">
				<thead><tr><th>Date</th><th>Invoice</th><th>Patient</th><th>Method</th><th>Channel</th><th>Reference</th><th class="text-right">Amount</th></tr></thead>
				<tbody>
					{#each pay.data ?? [] as p (p._id)}
						<tr>
							<td class="text-slate-500">{dateTime(p._creationTime)}</td>
							<td class="mono text-xs font-semibold">{p.invoiceNo}</td>
							<td>{p.patientName}</td>
							<td>{p.method}</td>
							<td><Badge tone={chanTone[p.channel] ?? 'slate'}>{p.channel.replace(/_/g, ' ')}</Badge></td>
							<td class="mono text-[11px] text-slate-500">{p.reference}</td>
							<td class="text-right font-bold text-emerald-700">{naira(p.amount)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</div>
{/if}
