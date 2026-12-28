<script lang="ts">
	import { Copy, CreditCard } from '@lucide/svelte';
	import { copy, date, naira } from '#lib/utils/format.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import Badge from '../ui/Badge.svelte';
	import SearchInput from '../ui/SearchInput.svelte';
	import EmptyState from '../ui/EmptyState.svelte';
	import Loading from '../ui/Loading.svelte';

	type Inv = { _id: string; invoiceNo: string; orderId: string; orderNo?: string; patientName: string; patientNo?: string; clinicName?: string; tests?: string; billTo: string; subtotal: number; discount: number; total: number; amountPaid: number; status: string; dueDate: string; payToken: string; _creationTime: number };
	let { rows, loading = false, orderBase, canPay = false, showClinic = true }: { rows: Inv[]; loading?: boolean; orderBase: string; canPay?: boolean; showClinic?: boolean } = $props();

	let term = $state('');
	let status = $state('');
	const tones: Record<string, string> = { paid: 'emerald', partial: 'amber', unpaid: 'rose', void: 'slate' };
	const view = $derived(
		rows.filter((r) => (!status || r.status === status) && (!term || [r.invoiceNo, r.orderNo, r.patientName, r.clinicName].some((x) => x?.toLowerCase().includes(term.toLowerCase()))))
	);
	const totals = $derived({
		billed: rows.filter((r) => r.status !== 'void').reduce((s, r) => s + r.total, 0),
		paid: rows.reduce((s, r) => s + r.amountPaid, 0),
		discount: rows.filter((r) => r.status !== 'void').reduce((s, r) => s + r.discount, 0)
	});
</script>

<div class="mb-6 grid gap-4 sm:grid-cols-4">
	<div class="card p-5"><p class="text-xs text-slate-500">Invoiced</p><p class="text-xl font-extrabold">{naira(totals.billed)}</p></div>
	<div class="card p-5"><p class="text-xs text-slate-500">Collected</p><p class="text-xl font-extrabold text-emerald-600">{naira(totals.paid)}</p></div>
	<div class="card p-5"><p class="text-xs text-slate-500">Outstanding</p><p class="text-xl font-extrabold text-rose-600">{naira(totals.billed - totals.paid)}</p></div>
	<div class="card p-5"><p class="text-xs text-slate-500">Partner discounts</p><p class="text-xl font-extrabold text-brand-600">{naira(totals.discount)}</p></div>
</div>

<div class="card overflow-hidden">
	<div class="flex flex-wrap items-center gap-3 p-5">
		<SearchInput bind:value={term} placeholder="Search invoice, patient, request…" class="w-full sm:w-80" />
		<div class="flex gap-2">
			{#each [['', 'All'], ['unpaid', 'Unpaid'], ['partial', 'Partial'], ['paid', 'Paid'], ['void', 'Void']] as [k, l] (k)}
				<button class="chip {status === k ? 'chip-active' : ''}" onclick={() => (status = k)}>{l}</button>
			{/each}
		</div>
	</div>
	{#if loading}
		<Loading rows={5} />
	{:else if !view.length}
		<EmptyState title="No invoices" body="Invoices are generated when GBridge confirms a test request." />
	{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Invoice</th><th>Patient</th>{#if showClinic}<th>Source</th>{/if}<th class="text-right">Gross</th><th class="text-right">Discount</th><th class="text-right">Total</th><th class="text-right">Paid</th><th>Status</th><th>Due</th><th></th></tr></thead>
				<tbody>
					{#each view as r (r._id)}
						<tr>
							<td><a class="font-mono text-xs font-semibold text-brand-700 hover:underline" href="{orderBase}/{r.orderId}">{r.invoiceNo}</a><span class="block text-[10px] text-slate-400">{r.orderNo}</span></td>
							<td><p class="text-sm font-semibold">{r.patientName}</p><p class="text-[11px] text-slate-400">{r.tests ?? r.patientNo}</p></td>
							{#if showClinic}<td class="text-xs">{r.clinicName}{#if r.billTo === 'clinic'}<Badge tone="sky" class="ml-1">clinic billed</Badge>{/if}</td>{/if}
							<td class="text-right text-sm">{naira(r.subtotal)}</td>
							<td class="text-right text-sm text-emerald-600">{r.discount ? `−${naira(r.discount)}` : '—'}</td>
							<td class="text-right text-sm font-bold">{naira(r.total)}</td>
							<td class="text-right text-sm">{naira(r.amountPaid)}</td>
							<td><Badge tone={tones[r.status]} dot>{r.status}</Badge></td>
							<td class="text-xs whitespace-nowrap">{date(r.dueDate)}</td>
							<td class="text-right whitespace-nowrap">
								{#if r.status === 'unpaid' || r.status === 'partial'}
									{#if canPay}<a class="btn btn-solid btn-sm" href="/pay/{r.payToken}?from=app"><CreditCard size={13} /> Pay</a>{/if}
									<button class="btn btn-ghost btn-sm" title="Copy payment link" onclick={() => copy(`${location.origin}/pay/${r.payToken}`).then(() => toast.success('Payment link copied'))}><Copy size={13} /></button>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
