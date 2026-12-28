<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { BadgePercent, Pencil, Plus, Trash } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { TEST_CATEGORIES } from '#convex/lib/constants.ts';
	import { date, naira } from '#lib/utils/format.ts';
	import Modal from '../ui/Modal.svelte';
	import Field from '../ui/Field.svelte';
	import Badge from '../ui/Badge.svelte';
	import EmptyState from '../ui/EmptyState.svelte';

	let { clinicId, editable = true }: { clinicId?: string; editable?: boolean } = $props();
	const client = useConvexClient();
	const rules = useQuery(api.discounts.forClinic, () => ({ token: tok(), clinicId: clinicId as Id<'clinics'> | undefined }));
	const catalog = useQuery(api.catalog.list, {});

	type Scope = 'all' | 'category' | 'test' | 'order';
	const scopeLabel: Record<Scope, string> = { test: 'Specific test', category: 'Test category', all: 'All tests', order: 'Combined tests (whole request)' };
	const blank = () => ({ scope: 'test' as Scope, category: '', testId: '', type: 'percent' as 'percent' | 'amount', value: 10, minSubtotal: '', minTests: '', validUntil: '', label: '', active: true });
	let open = $state(false);
	let editId = $state<string | undefined>();
	let form = $state(blank());
	let busy = $state(false);

	function edit(r?: any) {
		editId = r?._id;
		form = r
			? { scope: r.scope, category: r.category ?? '', testId: r.testId ?? '', type: r.type, value: r.value, minSubtotal: r.minSubtotal ?? '', minTests: r.minTests ?? '', validUntil: r.validUntil ?? '', label: r.label ?? '', active: r.active }
			: blank();
		open = true;
	}
	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!clinicId) return;
		busy = true;
		try {
			await client.mutation(api.discounts.save, {
				token: tok(),
				id: editId as Id<'discountRules'> | undefined,
				clinicId: clinicId as Id<'clinics'>,
				scope: form.scope,
				category: form.category || undefined,
				testId: (form.testId || undefined) as Id<'tests'> | undefined,
				type: form.type,
				value: Number(form.value),
				minSubtotal: form.minSubtotal ? Number(form.minSubtotal) : undefined,
				minTests: form.minTests ? Number(form.minTests) : undefined,
				validUntil: form.validUntil || undefined,
				label: form.label || undefined,
				active: form.active
			});
			toast.success('Discount saved', 'The clinic has been notified.');
			open = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	async function remove(id: string) {
		if (!confirm('Delete this discount rule?')) return;
		try {
			await client.mutation(api.discounts.remove, { token: tok(), id: id as Id<'discountRules'> });
			toast.success('Rule deleted');
		} catch (e) {
			toast.error(e);
		}
	}
	const testPrice = $derived((catalog.data ?? []).find((t) => t._id === form.testId)?.price);
</script>

<div class="card overflow-hidden">
	<div class="flex flex-wrap items-center justify-between gap-3 p-5">
		<div>
			<h3 class="section-title">{editable ? 'Partner discount rules' : 'Discounts offered by GBridge'}</h3>
			<p class="text-xs text-slate-500">Most specific rule wins: test → category → all tests. Combined-tests rules apply on top of the request total.</p>
		</div>
		{#if editable}<button class="btn btn-solid btn-sm" onclick={() => edit()}><Plus size={14} /> New rule</button>{/if}
	</div>
	{#if rules.data?.length}
		<div class="grid gap-3 p-5 pt-0 md:grid-cols-2">
			{#each rules.data as r (r._id)}
				<div class="relative overflow-hidden rounded-2xl border p-4 {r.active ? 'border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-white' : 'border-slate-200 bg-slate-50 opacity-60'}">
					<div class="flex items-start justify-between gap-3">
						<div>
							<p class="text-[11px] font-bold tracking-wider text-emerald-700 uppercase">{scopeLabel[r.scope as Scope]}</p>
							<p class="mt-1 text-2xl font-extrabold text-slate-900">{r.type === 'percent' ? `${r.value}%` : naira(r.value, 0)} <span class="text-sm font-semibold text-slate-500">off</span></p>
							<p class="mt-1 text-sm font-semibold text-slate-700">
								{#if r.scope === 'test'}{r.testName} <span class="text-xs text-slate-400">({r.testCode} · list {naira(r.testPrice ?? 0, 0)})</span>
								{:else if r.scope === 'category'}{r.category}
								{:else if r.scope === 'all'}Every test in the catalog
								{:else}Requests {r.minTests ? `with ${r.minTests}+ tests` : ''}{r.minSubtotal ? ` above ${naira(r.minSubtotal, 0)}` : ''}{!r.minTests && !r.minSubtotal ? 'of any size' : ''}{/if}
							</p>
							{#if r.label}<p class="text-xs text-slate-500">“{r.label}”</p>{/if}
							{#if r.validUntil}<p class="mt-1 text-[11px] text-slate-400">Valid until {date(r.validUntil)}</p>{/if}
						</div>
						<span class="grid size-10 shrink-0 place-items-center rounded-full bg-white text-emerald-600 shadow-sm"><BadgePercent size={18} /></span>
					</div>
					{#if editable}
						<div class="mt-3 flex gap-1 border-t border-emerald-100 pt-2">
							{#if !r.active}<Badge tone="slate">Paused</Badge>{/if}
							<button class="btn btn-ghost btn-sm ml-auto" onclick={() => edit(r)}><Pencil size={13} /> Edit</button>
							<button class="btn btn-ghost btn-sm text-rose-600" onclick={() => remove(r._id)}><Trash size={13} /></button>
						</div>
					{/if}
				</div>
			{/each}
		</div>
	{:else}
		<EmptyState icon={BadgePercent} title="No discounts yet" body={editable ? 'Create per-test, per-category or combined-tests discounts for this partner.' : 'GBridge has not configured partner discounts for your clinic yet.'} />
	{/if}
</div>

<Modal bind:open title={editId ? 'Edit discount rule' : 'New discount rule'} subtitle="Set as a percentage or a fixed Naira amount." size="md">
	<form id="rule-form" class="space-y-4" onsubmit={save}>
		<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
			{#each Object.entries(scopeLabel) as [k, label] (k)}
				<button type="button" class="rounded-xl border p-2.5 text-xs font-semibold {form.scope === k ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500'}" onclick={() => (form.scope = k as Scope)}>{label}</button>
			{/each}
		</div>
		{#if form.scope === 'test'}
			<Field label="Test" required>
				<select class="input" bind:value={form.testId} required>
					<option value="" disabled>Select test</option>
					{#each TEST_CATEGORIES as c (c)}
						<optgroup label={c}>{#each (catalog.data ?? []).filter((t) => t.category === c) as t (t._id)}<option value={t._id}>{t.name} — {naira(t.price, 0)}</option>{/each}</optgroup>
					{/each}
				</select>
			</Field>
		{:else if form.scope === 'category'}
			<Field label="Category" required><select class="input" bind:value={form.category} required><option value="" disabled>Select</option>{#each TEST_CATEGORIES as c (c)}<option>{c}</option>{/each}</select></Field>
		{:else if form.scope === 'order'}
			<div class="grid grid-cols-2 gap-4">
				<Field label="Minimum number of tests"><input class="input" type="number" min="0" bind:value={form.minTests} /></Field>
				<Field label="Minimum request value (₦)"><input class="input" type="number" min="0" bind:value={form.minSubtotal} /></Field>
			</div>
		{/if}
		<div class="grid grid-cols-2 gap-4">
			<Field label="Discount type"><select class="input" bind:value={form.type}><option value="percent">Percentage (%)</option><option value="amount">Fixed amount (₦)</option></select></Field>
			<Field label="Value" required hint={form.scope === 'test' && testPrice ? `List price ${naira(testPrice, 0)}` : undefined}><input class="input" type="number" min="0.01" step="any" bind:value={form.value} required /></Field>
			<Field label="Label shown to clinic"><input class="input" bind:value={form.label} placeholder="e.g. Gold partner rate" /></Field>
			<Field label="Valid until"><input class="input" type="date" bind:value={form.validUntil} /></Field>
		</div>
		<label class="flex items-center gap-2 text-sm"><input type="checkbox" class="accent-brand-500" bind:checked={form.active} /> Active</label>
	</form>
	{#snippet footer()}
		<button class="btn btn-outline" onclick={() => (open = false)}>Cancel</button>
		<button class="btn btn-primary" form="rule-form" disabled={busy}>Save rule</button>
	{/snippet}
</Modal>
