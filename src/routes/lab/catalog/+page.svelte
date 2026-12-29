<script lang="ts">
	import Glyph from '#lib/components/ui/Glyph.svelte';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Pencil, Plus, TestTubes, Trash } from '@lucide/svelte';
	import { api, type Doc, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { ADMIN_ROLES, DEPARTMENTS, SAMPLE_TYPES, TEST_CATEGORIES } from '#convex/lib/constants.ts';
	import { refRangeText } from '#convex/lib/pricing.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Price from '#lib/components/ui/Price.svelte';

	type Param = Doc<'tests'>['parameters'][number];
	type Form = { id?: Id<'tests'>; code: string; name: string; category: string; department: string; sampleType: string; container: string; price: string; turnaroundHours: string; description: string; preparation: string; reportStyle: 'parameters' | 'narrative'; parameters: (Param & { optionsText?: string })[]; active: boolean };

	const client = useConvexClient();
	const viewer = useViewer();
	const canEdit = $derived(ADMIN_ROLES.includes(viewer()?.role));
	const q = useQuery(api.catalog.list, { includeInactive: true });
	let term = $state('');
	let cat = $state('');
	const rows = $derived((q.data ?? []).filter((t) => (!cat || t.category === cat) && (!term || `${t.name} ${t.code}`.toLowerCase().includes(term.toLowerCase()))));
	const blank = (): Form => ({ code: '', name: '', category: TEST_CATEGORIES[0], department: DEPARTMENTS[0], sampleType: SAMPLE_TYPES[0], container: '', price: '', turnaroundHours: '24', description: '', preparation: '', reportStyle: 'parameters', parameters: [], active: true });
	let open = $state(false);
	let f = $state<Form>(blank());
	let busy = $state(false);

	function edit(t?: Doc<'tests'>) {
		f = t
			? { id: t._id, code: t.code, name: t.name, category: t.category, department: t.department, sampleType: t.sampleType, container: t.container ?? '', price: String(t.price), turnaroundHours: String(t.turnaroundHours), description: t.description ?? '', preparation: t.preparation ?? '', reportStyle: t.reportStyle, parameters: t.parameters.map((p) => ({ ...p, optionsText: p.options?.join(', ') })), active: t.active }
			: blank();
		open = true;
	}
	const num = (x: unknown) => (x === null || x === undefined || x === '' || Number.isNaN(Number(x)) ? undefined : Number(x));
	const addParam = () => (f.parameters = [...f.parameters, { name: '', kind: 'numeric', unit: '' }]);
	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await client.mutation(api.catalog.upsert, {
				token: tok(),
				id: f.id,
				code: f.code,
				name: f.name,
				category: f.category,
				department: f.department,
				sampleType: f.sampleType,
				container: f.container || undefined,
				price: Number(f.price),
				turnaroundHours: Number(f.turnaroundHours),
				description: f.description || undefined,
				preparation: f.preparation || undefined,
				reportStyle: f.reportStyle,
				active: f.active,
				parameters: f.parameters
					.filter((p) => p.name.trim())
					.map(({ optionsText, ...p }) => ({
						name: p.name.trim(),
						kind: p.kind,
						unit: p.unit || undefined,
						refLow: p.kind === 'numeric' ? num(p.refLow) : undefined,
						refHigh: p.kind === 'numeric' ? num(p.refHigh) : undefined,
						refText: p.refText || undefined,
						options: p.kind === 'option' ? (optionsText ?? '').split(',').map((s) => s.trim()).filter(Boolean) : undefined,
						normal: p.normal || undefined
					}))
			});
			toast.success(f.id ? 'Test updated' : 'Test added to catalog');
			open = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	async function toggle(t: Doc<'tests'>) {
		try {
			await client.mutation(api.catalog.setActive, { token: tok(), id: t._id, active: !t.active });
		} catch (err) {
			toast.error(err);
		}
	}
</script>

<svelte:head><title>Test catalog · GBridge Lab</title></svelte:head>

<PageHeader eyebrow="Configuration" title="Test catalog" subtitle="The exclusive list of tests, prices, sample types and result parameters used across every dropdown.">
	{#snippet actions()}{#if canEdit}<a class="btn btn-outline" href="/admin/pricing"><Glyph emoji="💰" bare /> Prices & discounts</a><button class="btn btn-primary" onclick={() => edit()}><Plus size={16} /> Add test</button>{/if}{/snippet}
</PageHeader>

<div class="card">
	<div class="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
		<SearchInput bind:value={term} placeholder="Search tests…" class="sm:w-72" />
		<select class="input select w-auto py-2 text-sm sm:ml-auto" bind:value={cat}>
			<option value="">All categories</option>
			{#each TEST_CATEGORIES as c (c)}<option>{c}</option>{/each}
		</select>
	</div>
	{#if q.isLoading}
		<Loading rows={6} />
	{:else if rows.length === 0}
		<EmptyState title="No tests" icon={TestTubes} />
	{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Code</th><th>Test</th><th>Category</th><th>Sample</th><th class="text-right">TAT</th><th class="text-right">Price</th><th>Params</th><th>Status</th>{#if canEdit}<th></th>{/if}</tr></thead>
				<tbody>
					{#each rows as t (t._id)}
						<tr class={t.active ? '' : 'opacity-60'}>
							<td class="mono text-xs font-bold text-brand-600">{t.code}</td>
							<td class="font-semibold">{t.name}</td>
							<td class="text-slate-600">{t.category}</td>
							<td class="text-slate-600">{t.sampleType}</td>
							<td class="text-right text-slate-600">{t.turnaroundHours}h</td>
							<td class="text-right"><Price test={t} /></td>
							<td class="text-slate-500">{t.reportStyle === 'narrative' ? 'Narrative' : t.parameters.length}</td>
							<td><Badge tone={t.active ? 'emerald' : 'slate'} dot>{t.active ? 'Active' : 'Inactive'}</Badge></td>
							{#if canEdit}
								<td class="text-right whitespace-nowrap">
									<button class="btn btn-ghost btn-sm" onclick={() => edit(t)}><Pencil size={14} /></button>
									<button class="btn btn-ghost btn-sm" onclick={() => toggle(t)}>{t.active ? 'Disable' : 'Enable'}</button>
								</td>
							{/if}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<Modal bind:open title={f.id ? `Edit ${f.code}` : 'Add test'} size="xl">
	<form id="test-form" class="space-y-5" onsubmit={save}>
		<div class="grid gap-4 md:grid-cols-4">
			<Field label="Code" required><input class="input mono uppercase" bind:value={f.code} required /></Field>
			<Field label="Test name" required class="md:col-span-3"><input class="input" bind:value={f.name} required /></Field>
			<Field label="Category" required><select class="input select" bind:value={f.category}>{#each TEST_CATEGORIES as c (c)}<option>{c}</option>{/each}</select></Field>
			<Field label="Department" required><select class="input select" bind:value={f.department}>{#each DEPARTMENTS as c (c)}<option>{c}</option>{/each}</select></Field>
			<Field label="Sample type" required><select class="input select" bind:value={f.sampleType}>{#each SAMPLE_TYPES as c (c)}<option>{c}</option>{/each}</select></Field>
			<Field label="Container"><input class="input" bind:value={f.container} placeholder="e.g. Lavender top" /></Field>
			<Field label="Price (₦)" required><input class="input" type="number" min="0" bind:value={f.price} required /></Field>
			<Field label="Turnaround (hours)" required><input class="input" type="number" min="1" bind:value={f.turnaroundHours} required /></Field>
			<Field label="Report style"><select class="input select" bind:value={f.reportStyle}><option value="parameters">Parameter table</option><option value="narrative">Narrative (imaging, histology)</option></select></Field>
			<label class="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={f.active} /> Active</label>
		</div>
		<div class="grid gap-4 md:grid-cols-2">
			<Field label="Description"><textarea class="input textarea" rows="2" bind:value={f.description}></textarea></Field>
			<Field label="Patient preparation"><textarea class="input textarea" rows="2" bind:value={f.preparation}></textarea></Field>
		</div>
		{#if f.reportStyle === 'parameters'}
			<div>
				<div class="mb-2 flex items-center justify-between"><p class="section-title">Result parameters</p><button type="button" class="btn btn-outline btn-sm" onclick={addParam}><Plus size={14} /> Parameter</button></div>
				<div class="space-y-2">
					{#each f.parameters as p, i (i)}
						<div class="grid grid-cols-12 items-end gap-2 rounded-xl bg-slate-50 p-3">
							<Field label="Name" class="col-span-3"><input class="input" bind:value={p.name} /></Field>
							<Field label="Type" class="col-span-2"><select class="input select" bind:value={p.kind}><option value="numeric">Numeric</option><option value="option">Options</option><option value="text">Text</option></select></Field>
							{#if p.kind === 'numeric'}
								<Field label="Unit" class="col-span-2"><input class="input" bind:value={p.unit} /></Field>
								<Field label="Ref low" class="col-span-2"><input class="input" type="number" step="any" bind:value={p.refLow} /></Field>
								<Field label="Ref high" class="col-span-2"><input class="input" type="number" step="any" bind:value={p.refHigh} /></Field>
							{:else if p.kind === 'option'}
								<Field label="Options (comma separated)" class="col-span-4"><input class="input" bind:value={p.optionsText} /></Field>
								<Field label="Normal" class="col-span-2"><input class="input" bind:value={p.normal} /></Field>
							{:else}
								<Field label="Reference text" class="col-span-6"><input class="input" bind:value={p.refText} /></Field>
							{/if}
							<button type="button" class="btn btn-ghost btn-sm col-span-1 text-rose-500" aria-label="Remove parameter" onclick={() => (f.parameters = f.parameters.filter((_, j) => j !== i))}><Trash size={14} /></button>
							{#if p.kind === 'numeric' && (p.refLow !== undefined || p.refHigh !== undefined)}<p class="col-span-12 text-[11px] text-slate-500">Reference: {refRangeText(p)}</p>{/if}
						</div>
					{/each}
				</div>
			</div>
		{/if}
	</form>
	{#snippet footer()}
		<button class="btn btn-outline" type="button" onclick={() => (open = false)}>Cancel</button>
		<button class="btn btn-primary" form="test-form" disabled={busy}>Save test</button>
	{/snippet}
</Modal>
