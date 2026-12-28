<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Building, Pencil, Plus } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { naira } from '#lib/utils/format.ts';
	import { WARD_TYPES } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';

	const client = useConvexClient();
	const q = useQuery(api.hospital.ipd.board, () => withToken());
	const blank = () => ({ id: '', name: '', type: WARD_TYPES[0], floor: '', dailyRate: 8000, nurseInCharge: '', beds: 6, active: true });
	let form = $state(blank());
	let open = $state(false);
	let busy = $state(false);
	function edit(w: NonNullable<typeof q.data>[number]) {
		form = { id: w._id, name: w.name, type: w.type, floor: w.floor ?? '', dailyRate: w.dailyRate, nurseInCharge: w.nurseInCharge ?? '', beds: 0, active: w.active };
		open = true;
	}
	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await client.mutation(api.hospital.ipd.saveWard, { token: tok(), id: (form.id || undefined) as Id<'wards'> | undefined, name: form.name, type: form.type, floor: form.floor || undefined, dailyRate: Number(form.dailyRate), nurseInCharge: form.nurseInCharge || undefined, beds: Number(form.beds) || undefined, active: form.active });
			toast.success(form.id ? 'Ward updated' : 'Ward created');
			open = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Wards & beds · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="In-patients" title="Wards & beds" subtitle="Set up wards, daily bed rates and add beds." back="/hospital/ipd">
	{#snippet actions()}<button class="btn btn-primary" onclick={() => { form = blank(); open = true; }}><Plus size={16} /> New ward</button>{/snippet}
</PageHeader>

{#if q.isLoading}<Loading rows={4} />{:else}
	<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
		{#each q.data ?? [] as w (w._id)}
			<div class="card card-pad">
				<div class="flex items-start justify-between">
					<div class="flex items-center gap-3"><span class="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-600"><Building size={18} /></span><div><p class="font-bold">{w.name}</p><p class="text-xs text-slate-500">{w.type}</p></div></div>
					<button class="btn btn-ghost p-2" onclick={() => edit(w)} aria-label="Edit ward"><Pencil size={15} /></button>
				</div>
				<div class="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
					<div class="rounded-xl bg-slate-50 p-2"><p class="text-slate-500">Beds</p><p class="text-lg font-bold">{w.beds.length}</p></div>
					<div class="rounded-xl bg-slate-50 p-2"><p class="text-slate-500">Occupied</p><p class="text-lg font-bold">{w.beds.filter((b) => b.status === 'occupied').length}</p></div>
					<div class="rounded-xl bg-slate-50 p-2"><p class="text-slate-500">Rate/day</p><p class="text-sm font-bold">{naira(w.dailyRate, 0)}</p></div>
				</div>
				<p class="mt-3 text-xs text-slate-500">{w.floor ?? ''}{w.nurseInCharge ? ` · In charge: ${w.nurseInCharge}` : ''} {#if !w.active}<Badge tone="slate">Closed</Badge>{/if}</p>
			</div>
		{/each}
	</div>
{/if}

<Modal bind:open title={form.id ? 'Edit ward' : 'New ward'} size="md">
	<form id="ward" class="grid gap-4 sm:grid-cols-2" onsubmit={save}>
		<Field label="Ward name" required class="sm:col-span-2"><input class="input" bind:value={form.name} required /></Field>
		<Field label="Type" required><select class="input select" bind:value={form.type}>{#each WARD_TYPES as t (t)}<option>{t}</option>{/each}</select></Field>
		<Field label="Floor / block"><input class="input" bind:value={form.floor} /></Field>
		<Field label="Daily bed rate (₦)" required><input class="input" type="number" min="0" bind:value={form.dailyRate} /></Field>
		<Field label="Nurse in charge"><input class="input" bind:value={form.nurseInCharge} /></Field>
		<Field label={form.id ? 'Add more beds' : 'Number of beds'}><input class="input" type="number" min="0" max="60" bind:value={form.beds} /></Field>
		{#if form.id}<label class="flex items-center gap-2 self-end pb-3 text-sm"><input type="checkbox" bind:checked={form.active} /> Ward open</label>{/if}
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button><button class="btn btn-primary" form="ward" disabled={busy}>Save ward</button>{/snippet}
</Modal>
