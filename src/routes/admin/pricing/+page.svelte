<script lang="ts">
	import Glyph from '#lib/components/ui/Glyph.svelte';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Pencil } from '@lucide/svelte';
	import { api, type Doc } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { TEST_CATEGORIES } from '#convex/lib/constants.ts';
	import { testPrice } from '#convex/lib/pricing.ts';
	import { naira } from '#lib/utils/format.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Price from '#lib/components/ui/Price.svelte';

	const client = useConvexClient();
	const q = useQuery(api.catalog.list, { includeInactive: true });
	let term = $state('');
	let cat = $state('');
	let offersOnly = $state(false);
	const all = $derived(q.data ?? []);
	const onOffer = $derived(all.filter((t) => testPrice(t).off > 0));
	const rows = $derived(
		all.filter(
			(t) =>
				(!cat || t.category === cat) &&
				(!offersOnly || testPrice(t).off > 0) &&
				(!term || `${t.name} ${t.code}`.toLowerCase().includes(term.toLowerCase()))
		)
	);

	let open = $state(false);
	let busy = $state(false);
	let current = $state<Doc<'tests'> | null>(null);
	let f = $state({ price: '' as string | number, type: 'none' as 'none' | 'percent' | 'amount', value: '' as string | number, until: '', label: '' });

	function edit(t: Doc<'tests'>) {
		current = t;
		f = { price: t.price, type: t.discountType ?? 'none', value: t.discountValue ?? '', until: t.discountUntil ?? '', label: t.discountLabel ?? '' };
		open = true;
	}

	/** What patients will pay if the form is saved as it stands. */
	const preview = $derived({
		price: Number(f.price) || 0,
		discountType: f.type === 'none' ? undefined : f.type,
		discountValue: Number(f.value) || 0,
		discountUntil: f.until || undefined
	});

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!current) return;
		busy = true;
		try {
			await client.mutation(api.catalog.setPricing, {
				token: tok(),
				id: current._id,
				price: Number(f.price),
				discount: f.type === 'none' ? null : { type: f.type, value: Number(f.value), until: f.until || undefined, label: f.label || undefined }
			});
			toast.success('Price updated', `${current.name} now shows the new price everywhere.`);
			open = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Test pricing · GBridge Admin</title></svelte:head>

<PageHeader eyebrow="Enterprise" title="Test pricing & discounts" info="Set the list price and an optional public offer per test. A request uses the better of the public offer and the clinic’s partner discount — they never stack. Already-issued invoices keep their amounts." subtitle="Change a price or add a discount here and it shows straight away on the public price list, every test dropdown and every new request. Invoices already issued keep their amounts." />

<div class="grid gap-4 sm:grid-cols-3">
	<StatCard label="Tests in the catalogue" value={all.length} emoji="🧪" tone="brand" />
	<StatCard label="Discounted today" value={onOffer.length} emoji="🏷️" tone="emerald" />
	<StatCard label="Biggest saving" value={naira(Math.max(0, ...onOffer.map((t) => testPrice(t).off)), 0)} emoji="🎉" tone="amber" />
</div>

<div class="card mt-6">
	<div class="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
		<SearchInput bind:value={term} placeholder="Search tests…" class="sm:w-72" />
		<label class="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" class="accent-emerald-600" bind:checked={offersOnly} /> Discounted only</label>
		<select class="input select w-auto py-2 text-sm sm:ml-auto" bind:value={cat} aria-label="Category">
			<option value="">All categories</option>
			{#each TEST_CATEGORIES as c (c)}<option>{c}</option>{/each}
		</select>
	</div>
	{#if q.isLoading}
		<Loading rows={6} />
	{:else if rows.length === 0}
		<EmptyState title="No tests match" emoji="🔍" />
	{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Code</th><th>Test</th><th class="hidden xl:table-cell">Category</th><th class="text-right">List price</th><th class="text-right">Patients pay</th><th class="hidden lg:table-cell">Discount ends</th><th></th></tr></thead>
				<tbody>
					{#each rows as t (t._id)}
						<tr class={t.active ? '' : 'opacity-60'}>
							<td class="mono text-xs font-bold text-brand-600">{t.code}</td>
							<td class="font-semibold">{t.name}{#if !t.active}<span class="ml-2 text-[11px] font-medium text-slate-400">inactive</span>{/if}</td>
							<td class="hidden text-slate-600 xl:table-cell">{t.category}</td>
							<td class="text-right text-slate-600">{naira(t.price, 0)}</td>
							<td class="text-right"><Price test={t} /></td>
							<td class="hidden text-slate-500 lg:table-cell">{testPrice(t).off ? (t.discountUntil ?? 'No end date') : '—'}</td>
							<td class="text-right"><button class="btn btn-outline btn-sm" onclick={() => edit(t)}><Pencil size={14} /> Edit price</button></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<Modal bind:open title={current ? current.name : 'Edit price'} subtitle={current?.code}>
	<form id="price-form" class="space-y-4" onsubmit={save}>
		<Field label="List price (₦)" required info="The standard walk-in price before any discount."><input class="input" type="number" min="0" step="any" bind:value={f.price} required /></Field>
		<div class="grid gap-4 sm:grid-cols-2">
			<Field label="Discount" info="A public offer shown on the price list. Partner clinics get whichever is better: this offer or their own discount.">
				<select class="input select" bind:value={f.type}>
					<option value="none">No discount</option>
					<option value="percent">Percentage (%)</option>
					<option value="amount">Fixed amount (₦)</option>
				</select>
			</Field>
			{#if f.type !== 'none'}
				<Field label={f.type === 'percent' ? 'Percentage off' : 'Amount off (₦)'} required><input class="input" type="number" min="0" max={f.type === 'percent' ? 100 : undefined} step="any" bind:value={f.value} required /></Field>
				<Field label="Last day (optional)" hint="Leave empty to run until you remove it."><input class="input" type="date" bind:value={f.until} /></Field>
				<Field label="Offer name (optional)"><input class="input" bind:value={f.label} placeholder="e.g. New Year health check" /></Field>
			{/if}
		</div>
		<div class="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 p-4">
			<p class="text-sm font-semibold text-emerald-800"><Glyph emoji="👀" bare /> Patients will see</p>
			<Price test={preview} size="lg" decimals={2} />
		</div>
	</form>
	{#snippet footer()}
		<button class="btn btn-outline" type="button" onclick={() => (open = false)}>Cancel</button>
		<button class="btn btn-primary" form="price-form" disabled={busy}>Save price</button>
	{/snippet}
</Modal>
