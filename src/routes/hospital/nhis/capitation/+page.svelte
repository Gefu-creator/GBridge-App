<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { HandCoins } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { dateTime, naira } from '#lib/utils/format.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';

	const client = useConvexClient();
	let month = $state(new Date().toISOString().slice(0, 7));
	const q = useQuery(api.hospital.nhis.capitation, () => withToken({ month }));
	const rows = $derived(q.data?.rows ?? []);
	const expected = $derived(rows.reduce((s, r) => s + r.expected, 0));
	const received = $derived(rows.reduce((s, r) => s + r.received, 0));
	type Row = (typeof rows)[number];
	let rec = $state<Row | null>(null);
	let form = $state({ received: 0, reference: '' });
	let busy = $state(false);
	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!rec) return;
		busy = true;
		try {
			await client.mutation(api.hospital.nhis.recordCapitation, { token: tok(), hmoId: rec.hmoId, month, enrolees: rec.enrolees, expected: rec.expected, received: Number(form.received), reference: form.reference || undefined });
			toast.success('Capitation recorded');
			rec = null;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Capitation · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="NHIS & Insurance" title="Capitation" subtitle="Monthly per-enrolee payments for patients who chose this hospital as their primary facility.">
	{#snippet actions()}<input class="input w-44" type="month" bind:value={month} />{/snippet}
</PageHeader>

<div class="mb-6 grid gap-4 sm:grid-cols-3">
	<StatCard label="Expected for {month}" value={naira(expected, 0)} icon={HandCoins} tone="brand" />
	<StatCard label="Received" value={naira(received, 0)} icon={HandCoins} tone="emerald" />
	<StatCard label="Shortfall" value={naira(Math.max(0, expected - received), 0)} icon={HandCoins} tone="rose" />
</div>

<div class="card mb-6">
	{#if q.isLoading}<Loading rows={4} />{:else if !rows.length}<EmptyState title="No capitated enrolees this month" icon={HandCoins} />{:else}
		<div class="overflow-x-auto"><table class="table">
			<thead><tr><th>Insurer</th><th class="text-right">Capitated enrolees</th><th class="text-right">Expected</th><th class="text-right">Received</th><th class="text-right">Variance</th><th></th></tr></thead>
			<tbody>
				{#each rows as r (r.hmoId)}
					<tr>
						<td><p class="font-semibold">{r.hmoName}</p><p class="text-[11px] text-slate-500">{r.type}</p></td>
						<td class="text-right">{r.enrolees}</td>
						<td class="text-right">{naira(r.expected, 0)}</td>
						<td class="text-right text-emerald-700">{naira(r.received, 0)}</td>
						<td class={['text-right font-semibold', r.received - r.expected < 0 ? 'text-rose-600' : 'text-emerald-600']}>{naira(r.received - r.expected, 0)}</td>
						<td class="text-right"><button class="btn btn-outline btn-sm" onclick={() => { rec = r; form = { received: Math.max(0, r.expected - r.received), reference: '' }; }}>Record payment</button></td>
					</tr>
				{/each}
			</tbody>
		</table></div>
	{/if}
</div>

<div class="card">
	<p class="section-title p-4">Recent capitation receipts</p>
	{#if !q.data?.history.length}<p class="px-4 pb-4 text-sm text-slate-500">None recorded yet.</p>{:else}
		<div class="overflow-x-auto"><table class="table">
			<thead><tr><th>Received</th><th>Insurer</th><th>Month</th><th class="text-right">Amount</th><th>Reference</th><th>By</th></tr></thead>
			<tbody>{#each q.data.history as p (p._id)}<tr><td class="text-sm text-slate-500">{dateTime(p.receivedAt)}</td><td>{p.hmoName}</td><td>{p.month}</td><td class="text-right font-semibold">{naira(p.received, 0)}</td><td class="mono text-xs">{p.reference ?? '—'}</td><td class="text-sm">{p.recordedByName}</td></tr>{/each}</tbody>
		</table></div>
	{/if}
</div>

<Modal open={!!rec} onclose={() => (rec = null)} title="Record capitation · {rec?.hmoName ?? ''}" subtitle="{month} · {rec?.enrolees ?? 0} enrolees · expected {naira(rec?.expected ?? 0, 0)}" size="sm">
	<form id="cap" class="space-y-4" onsubmit={save}>
		<Field label="Amount received (₦)" required><input class="input" type="number" min="1" bind:value={form.received} required /></Field>
		<Field label="Bank / remittance reference"><input class="input" bind:value={form.reference} /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (rec = null)}>Cancel</button><button class="btn btn-primary" form="cap" disabled={busy}>Save</button>{/snippet}
</Modal>
