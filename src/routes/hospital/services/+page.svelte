<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { ClipboardList, Pencil, Plus } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { naira } from '#lib/utils/format.ts';
	import { BILL_CATEGORIES, SERVICE_CATEGORIES, type BillCategory } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const isAdmin = $derived(['super_admin', 'hospital_admin'].includes(viewer().role));
	const q = useQuery(api.hospital.billing.services, () => withToken({ includeInactive: true }));
	let term = $state('');
	let cat = $state('');
	const rows = $derived((q.data ?? []).filter((s) => (!cat || s.category === cat) && (!term || `${s.code} ${s.name}`.toLowerCase().includes(term.toLowerCase()))));
	const blank = () => ({ id: '', code: '', name: '', category: SERVICE_CATEGORIES[0], billCategory: 'consultation' as BillCategory, price: 0, nhisCovered: true, nhisTariff: '' as number | '', active: true });
	let form = $state(blank());
	let open = $state(false);
	let busy = $state(false);
	function edit(s: NonNullable<typeof q.data>[number]) {
		form = { id: s._id, code: s.code, name: s.name, category: s.category, billCategory: s.billCategory, price: s.price, nhisCovered: s.nhisCovered, nhisTariff: s.nhisTariff ?? '', active: s.active };
		open = true;
	}
	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			const { id, nhisTariff, ...rest } = form;
			await client.mutation(api.hospital.billing.saveService, { token: tok(), id: (id || undefined) as Id<'hospitalServices'> | undefined, ...rest, price: Number(rest.price), nhisTariff: nhisTariff === '' ? undefined : Number(nhisTariff) });
			toast.success('Tariff saved');
			open = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Service tariff · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Service Mgt" title="Service tariff" subtitle="Prices for consultations, procedures, nursing and other hospital services. Lab tests are priced in the lab catalogue; drugs in pharmacy inventory.">
	{#snippet actions()}{#if isAdmin}<button class="btn btn-primary" onclick={() => { form = blank(); open = true; }}><Plus size={16} /> New service</button>{/if}{/snippet}
</PageHeader>

<div class="card">
	<div class="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
		<select class="input select w-48" bind:value={cat}><option value="">All categories</option>{#each SERVICE_CATEGORIES as c (c)}<option>{c}</option>{/each}</select>
		<SearchInput bind:value={term} placeholder="Search code or service" class="ml-auto w-full sm:w-72" />
	</div>
	{#if q.isLoading}<Loading rows={6} />{:else if !rows.length}<EmptyState title="No services" icon={ClipboardList} />{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Code</th><th>Service</th><th>Category</th><th>Bills as</th><th class="text-right">Price</th><th class="text-right">NHIS tariff</th><th>Status</th>{#if isAdmin}<th></th>{/if}</tr></thead>
				<tbody>
					{#each rows as s (s._id)}
						<tr class={[!s.active && 'opacity-50']}>
							<td class="mono text-xs font-semibold">{s.code}</td>
							<td class="font-medium">{s.name}</td>
							<td class="text-sm">{s.category}</td>
							<td class="text-sm">{BILL_CATEGORIES[s.billCategory]}</td>
							<td class="text-right font-semibold">{naira(s.price, 0)}</td>
							<td class="text-right text-sm">{s.nhisCovered ? (s.nhisTariff != null ? naira(s.nhisTariff, 0) : 'Covered') : '—'}</td>
							<td><Badge tone={s.active ? 'emerald' : 'slate'}>{s.active ? 'Active' : 'Retired'}</Badge></td>
							{#if isAdmin}<td class="text-right"><button class="btn btn-ghost p-2" aria-label="Edit" onclick={() => edit(s)}><Pencil size={15} /></button></td>{/if}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<Modal bind:open title={form.id ? 'Edit service' : 'New service'} size="md">
	<form id="svc" class="grid gap-4 sm:grid-cols-2" onsubmit={save}>
		<Field label="Code" required><input class="input uppercase" bind:value={form.code} required placeholder="e.g. PROC-DRS" /></Field>
		<Field label="Price (₦)" required><input class="input" type="number" min="0" bind:value={form.price} required /></Field>
		<Field label="Service name" required class="sm:col-span-2"><input class="input" bind:value={form.name} required /></Field>
		<Field label="Category" required><select class="input select" bind:value={form.category}>{#each SERVICE_CATEGORIES as c (c)}<option>{c}</option>{/each}</select></Field>
		<Field label="Bill category" required hint="Decides insurance cover rules."><select class="input select" bind:value={form.billCategory}>{#each Object.entries(BILL_CATEGORIES) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></Field>
		<label class="flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={form.nhisCovered} /> Covered by NHIS / HMOs</label>
		<Field label="NHIS tariff (₦)"><input class="input" type="number" min="0" bind:value={form.nhisTariff} disabled={!form.nhisCovered} /></Field>
		{#if form.id}<label class="flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={form.active} /> Active</label>{/if}
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button><button class="btn btn-primary" form="svc" disabled={busy}>Save</button>{/snippet}
</Modal>
