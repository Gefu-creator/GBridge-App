<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { page } from '$app/state';
	import { AlertTriangle, ArrowRightLeft, CalendarX, ClipboardList, History, PackagePlus, Pencil, Plus, Trash2, Wallet } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { date, dateTime, naira, todayISO } from '#lib/utils/format.ts';
	import { DOSAGE_FORMS, DRUG_CATEGORIES, HOSPITAL_DEPARTMENTS, STOCK_LOCATIONS, STOCK_UNITS } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const canManage = $derived(['super_admin', 'hospital_admin', 'pharmacist'].includes(viewer().role));
	const inv = useQuery(api.hospital.pharmacy.inventory, () => withToken({}));
	const dept = useQuery(api.hospital.pharmacy.departmentStock, () => withToken());
	const reqs = useQuery(api.hospital.pharmacy.stockRequests, () => withToken());
	let tab = $state(page.url.searchParams.get('tab') ?? 'overview');
	let kind = $state<'all' | 'medication' | 'supply'>('all');
	let flag = $state<'' | 'low' | 'expiring'>('');
	let term = $state('');
	const drugs = $derived(inv.data?.drugs ?? []);
	const s = $derived(inv.data?.summary);
	const filtered = $derived(
		drugs.filter(
			(d) =>
				(kind === 'all' || d.kind === kind) &&
				(!flag || (flag === 'low' ? d.low : d.expired || d.expiringSoon)) &&
				(!term || `${d.name} ${d.code} ${d.genericName ?? ''} ${d.category}`.toLowerCase().includes(term.toLowerCase()))
		)
	);
	const maxQty = $derived(Math.max(1, ...drugs.map((d) => d.quantity)));
	type Drug = (typeof drugs)[number];
	let busy = $state(false);
	async function run(fn: () => Promise<unknown>, ok: string) {
		busy = true;
		try {
			await fn();
			toast.success(ok);
			return true;
		} catch (e) {
			toast.error(e);
			return false;
		} finally {
			busy = false;
		}
	}

	// Add / edit item
	const blank = () => ({ id: '', name: '', genericName: '', category: DRUG_CATEGORIES[0], kind: 'medication' as 'medication' | 'supply', form: DOSAGE_FORMS[0], unit: STOCK_UNITS[0], unitPrice: 0, costPrice: 0, reorderLevel: 20, location: STOCK_LOCATIONS[0], batchNo: '', expiryDate: '', nhisCovered: true, openingStock: 0, active: true });
	let item = $state(blank());
	let itemOpen = $state(false);
	function editItem(d: Drug) {
		item = { id: d._id, name: d.name, genericName: d.genericName ?? '', category: d.category, kind: d.kind, form: d.form, unit: d.unit, unitPrice: d.unitPrice, costPrice: d.costPrice, reorderLevel: d.reorderLevel, location: d.location, batchNo: d.batchNo ?? '', expiryDate: d.expiryDate ?? '', nhisCovered: d.nhisCovered, openingStock: 0, active: d.active };
		itemOpen = true;
	}
	async function saveItem(e: SubmitEvent) {
		e.preventDefault();
		const { id, openingStock, genericName, batchNo, expiryDate, ...rest } = item;
		const ok = await run(
			() => client.mutation(api.hospital.pharmacy.saveDrug, { token: tok(), id: (id || undefined) as Id<'drugs'> | undefined, ...rest, unitPrice: Number(rest.unitPrice), costPrice: Number(rest.costPrice), reorderLevel: Number(rest.reorderLevel), genericName: genericName || undefined, batchNo: batchNo || undefined, expiryDate: expiryDate || undefined, openingStock: id ? undefined : Number(openingStock) }),
			id ? 'Item updated' : 'Item added'
		);
		if (ok) itemOpen = false;
	}

	// Restock
	let restockFor = $state<Drug | null>(null);
	let rs = $state({ quantity: 0, batchNo: '', expiryDate: '', costPrice: 0, supplier: '' });
	async function restock(e: SubmitEvent) {
		e.preventDefault();
		if (await run(() => client.mutation(api.hospital.pharmacy.restock, { token: tok(), id: restockFor!._id, quantity: Number(rs.quantity), batchNo: rs.batchNo || undefined, expiryDate: rs.expiryDate || undefined, costPrice: Number(rs.costPrice) || undefined, supplier: rs.supplier || undefined }), 'Stock received')) restockFor = null;
	}

	// Adjust / transfer / write off
	let adjFor = $state<Drug | null>(null);
	let adj = $state({ type: 'transfer' as 'adjustment' | 'expired' | 'transfer', quantity: 0, note: '', department: HOSPITAL_DEPARTMENTS[0] });
	async function adjust(e: SubmitEvent) {
		e.preventDefault();
		if (await run(() => client.mutation(api.hospital.pharmacy.adjust, { token: tok(), id: adjFor!._id, type: adj.type, quantity: Number(adj.quantity), note: adj.note, department: adj.type === 'transfer' ? adj.department : undefined }), 'Stock updated')) adjFor = null;
	}

	// Movements
	let histFor = $state<Drug | null>(null);
	const moves = useQuery(api.hospital.pharmacy.movements, () => (histFor ? { token: tok(), drugId: histFor._id } : 'skip'));

	// Stock request
	let reqOpen = $state(false);
	let req = $state({ department: HOSPITAL_DEPARTMENTS[0], note: '', items: [{ drugId: '', quantity: 0 }] });
	async function sendRequest(e: SubmitEvent) {
		e.preventDefault();
		const ok = await run(() => client.mutation(api.hospital.pharmacy.requestStock, { token: tok(), department: req.department, note: req.note || undefined, items: req.items.filter((i) => i.drugId).map((i) => ({ drugId: i.drugId as Id<'drugs'>, quantity: Number(i.quantity) })) }), 'Stock request sent to the pharmacy');
		if (ok) {
			reqOpen = false;
			req = { department: HOSPITAL_DEPARTMENTS[0], note: '', items: [{ drugId: '', quantity: 0 }] };
		}
	}
	const decide = (id: Id<'stockRequests'>, approve: boolean) => run(() => client.mutation(api.hospital.pharmacy.decideStockRequest, { token: tok(), id, approve }), approve ? 'Request fulfilled — stock transferred' : 'Request rejected');
</script>

<svelte:head><title>Inventory · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Pharmacy" title="Inventory" subtitle="Medications and supplies, stock levels, expiry and transfers to departments.">
	{#snippet actions()}
		<button class="btn btn-outline" onclick={() => (reqOpen = true)}><ClipboardList size={16} /> Request stock</button>
		{#if canManage}<button class="btn btn-primary" onclick={() => { item = blank(); itemOpen = true; }}><Plus size={16} /> Add item</button>{/if}
	{/snippet}
</PageHeader>

<div class="mb-5"><Tabs bind:value={tab} tabs={[{ id: 'overview', label: 'Stock Overview' }, { id: 'department', label: 'Department Stocks' }, { id: 'requests', label: 'Stock Request', count: s?.pendingRequests ?? 0 }]} /></div>

{#if tab === 'overview'}
	<div class="mb-4 flex flex-wrap gap-2">
		{#each [['all', 'All'], ['medication', 'Medications'], ['supply', 'Other Supplies']] as [k, l] (k)}<button class={['chip', kind === k && 'chip-active']} onclick={() => (kind = k as 'all')}>{l}</button>{/each}
	</div>
	<div class="mb-6 grid gap-4 lg:grid-cols-4">
		<div class="rounded-3xl gradient-brand p-6 text-white shadow-glow lg:col-span-1">
			<div class="flex items-center gap-2 text-sm text-white/80"><Wallet size={16} /> Stock Value</div>
			<p class="mt-2 text-3xl font-extrabold">{naira(s?.stockValue ?? 0, 0)}</p>
			<div class="mt-4 grid grid-cols-2 gap-2 text-xs">
				<div class="rounded-xl bg-white/15 p-2"><p class="text-white/70">Stock Cost</p><p class="font-bold">{naira(s?.stockCost ?? 0, 0)}</p></div>
				<div class="rounded-xl bg-white/15 p-2"><p class="text-white/70">Expected Profit</p><p class="font-bold">{naira((s?.stockValue ?? 0) - (s?.stockCost ?? 0), 0)}</p></div>
			</div>
		</div>
		<button class={['card card-pad text-left transition hover:border-rose-200', flag === 'low' && 'ring-2 ring-rose-300']} onclick={() => (flag = flag === 'low' ? '' : 'low')}>
			<div class="flex items-center gap-2 text-sm text-slate-500"><AlertTriangle size={16} class="text-rose-500" /> Low Stocks</div>
			<p class="mt-2 text-3xl font-extrabold">{s?.lowStock ?? 0}</p><p class="hint">At or below reorder level · click to filter</p>
		</button>
		<button class={['card card-pad text-left transition hover:border-amber-200', flag === 'expiring' && 'ring-2 ring-amber-300']} onclick={() => (flag = flag === 'expiring' ? '' : 'expiring')}>
			<div class="flex items-center gap-2 text-sm text-slate-500"><CalendarX size={16} class="text-amber-500" /> Expiring Soon</div>
			<p class="mt-2 text-3xl font-extrabold">{s?.expiringSoon ?? 0}</p><p class="hint">Expired or within 90 days</p>
		</button>
		<button class="card card-pad text-left transition hover:border-brand-200" onclick={() => (tab = 'requests')}>
			<div class="flex items-center gap-2 text-sm text-slate-500"><ClipboardList size={16} class="text-brand-500" /> Stock Request</div>
			<p class="mt-2 text-3xl font-extrabold">{s?.pendingRequests ?? 0}</p><p class="hint">Pending department requests</p>
		</button>
	</div>

	<div class="card">
		<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
			<p class="section-title">All Stocks {#if flag}<button class="chip chip-active ml-2" onclick={() => (flag = '')}>{flag === 'low' ? 'Low stock' : 'Expiring'} ✕</button>{/if}</p>
			<SearchInput bind:value={term} placeholder="Search stock name or code" class="w-full sm:w-72" />
		</div>
		{#if inv.isLoading}<Loading rows={6} />{:else if !filtered.length}<EmptyState title="No items" icon={PackagePlus} />{:else}
			<div class="overflow-x-auto">
				<table class="table">
					<thead><tr><th>Stock Name</th><th>Category</th><th>Unit Price</th><th>Stock Quantity</th><th>Expiry Date</th><th>Last Restock</th>{#if canManage}<th></th>{/if}</tr></thead>
					<tbody>
						{#each filtered as d (d._id)}
							<tr>
								<td><p class="font-semibold">{d.name}</p><p class="mono text-[11px] text-slate-500">{d.code} · {d.form}{d.nhisCovered ? ' · NHIS' : ''}</p></td>
								<td class="text-sm">{d.category}</td>
								<td>{naira(d.unitPrice, 0)}</td>
								<td class="min-w-44">
									<p class={['text-sm font-semibold', d.low && 'text-rose-600']}>{d.quantity} {d.unit}</p>
									<div class="mt-1 h-1.5 rounded-full bg-slate-100"><div class={['h-1.5 rounded-full', d.low ? 'bg-rose-500' : 'gradient-brand']} style="width:{Math.max(3, (d.quantity / maxQty) * 100)}%"></div></div>
								</td>
								<td class="text-sm">{#if d.expiryDate}<span class={[d.expired ? 'font-semibold text-rose-600' : d.expiringSoon && 'font-semibold text-amber-600']}>{date(d.expiryDate)}</span>{#if d.expired}<Badge tone="rose">Expired</Badge>{/if}{:else}—{/if}</td>
								<td class="text-sm text-slate-500">{d.lastRestockAt ? date(d.lastRestockAt) : '—'}</td>
								{#if canManage}
									<td class="text-right whitespace-nowrap">
										<button class="btn btn-outline btn-sm" onclick={() => { restockFor = d; rs = { quantity: 0, batchNo: d.batchNo ?? '', expiryDate: '', costPrice: d.costPrice, supplier: '' }; }}><PackagePlus size={14} /> Restock</button>
										<button class="btn btn-ghost btn-sm" aria-label="Transfer or adjust" title="Transfer / adjust" onclick={() => { adjFor = d; adj = { type: 'transfer', quantity: 0, note: '', department: HOSPITAL_DEPARTMENTS[0] }; }}><ArrowRightLeft size={14} /></button>
										<button class="btn btn-ghost btn-sm" aria-label="Stock history" title="Stock history" onclick={() => (histFor = d)}><History size={14} /></button>
										<button class="btn btn-ghost btn-sm" aria-label="Edit" title="Edit" onclick={() => editItem(d)}><Pencil size={14} /></button>
									</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</div>
{:else if tab === 'department'}
	<div class="card">
		{#if !dept.data?.length}<EmptyState title="No stock issued to departments yet" body="Transfers from the pharmacy and fulfilled stock requests show here." icon={ArrowRightLeft} />{:else}
			<div class="overflow-x-auto"><table class="table">
				<thead><tr><th>Department</th><th>Item</th><th>Issued</th><th>Last issued</th></tr></thead>
				<tbody>{#each dept.data as r (r.department + r.drugId)}<tr><td class="font-semibold">{r.department}</td><td>{r.drugName}</td><td>{r.quantity} {r.unit}</td><td class="text-sm text-slate-500">{dateTime(r.last)}</td></tr>{/each}</tbody>
			</table></div>
		{/if}
	</div>
{:else}
	<div class="card">
		{#if !reqs.data?.length}<EmptyState title="No stock requests" icon={ClipboardList} />{:else}
			<div class="overflow-x-auto"><table class="table">
				<thead><tr><th>Request</th><th>Department</th><th>Items</th><th>By</th><th>Status</th><th></th></tr></thead>
				<tbody>
					{#each reqs.data as r (r._id)}
						<tr>
							<td><p class="mono text-xs font-semibold">{r.requestNo}</p><p class="text-[11px] text-slate-500">{dateTime(r._creationTime)}</p></td>
							<td>{r.department}</td>
							<td class="text-sm">{r.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}{#if r.note}<p class="text-[11px] text-slate-400">{r.note}</p>{/if}</td>
							<td class="text-sm">{r.requestedByName}</td>
							<td><Badge tone={r.status === 'pending' ? 'amber' : r.status === 'fulfilled' ? 'emerald' : 'rose'}>{r.status}</Badge>{#if r.decidedByName}<p class="text-[11px] text-slate-400">{r.decidedByName}</p>{/if}</td>
							<td class="text-right whitespace-nowrap">{#if canManage && r.status === 'pending'}<button class="btn btn-success btn-sm" disabled={busy} onclick={() => decide(r._id, true)}>Fulfil</button> <button class="btn btn-ghost btn-sm" disabled={busy} onclick={() => decide(r._id, false)}>Reject</button>{/if}</td>
						</tr>
					{/each}
				</tbody>
			</table></div>
		{/if}
	</div>
{/if}

<Modal bind:open={itemOpen} title={item.id ? 'Edit item' : 'Add stock item'} size="lg">
	<form id="item" class="grid gap-4 sm:grid-cols-2" onsubmit={saveItem}>
		<Field label="Name" required><input class="input" bind:value={item.name} required placeholder="e.g. Amoxicillin 500mg" /></Field>
		<Field label="Generic name"><input class="input" bind:value={item.genericName} /></Field>
		<Field label="Kind" required><select class="input select" bind:value={item.kind}><option value="medication">Medication</option><option value="supply">Other supply</option></select></Field>
		<Field label="Category" required><select class="input select" bind:value={item.category}>{#each DRUG_CATEGORIES as c (c)}<option>{c}</option>{/each}</select></Field>
		<Field label="Form" required><select class="input select" bind:value={item.form}>{#each DOSAGE_FORMS as c (c)}<option>{c}</option>{/each}</select></Field>
		<Field label="Stock unit" required><select class="input select" bind:value={item.unit}>{#each STOCK_UNITS as c (c)}<option>{c}</option>{/each}</select></Field>
		<Field label="Selling price per unit (₦)" required><input class="input" type="number" min="0" step="0.01" bind:value={item.unitPrice} /></Field>
		<Field label="Cost price per unit (₦)" required><input class="input" type="number" min="0" step="0.01" bind:value={item.costPrice} /></Field>
		<Field label="Reorder level" required><input class="input" type="number" min="0" bind:value={item.reorderLevel} /></Field>
		<Field label="Store location" required><select class="input select" bind:value={item.location}>{#each STOCK_LOCATIONS as c (c)}<option>{c}</option>{/each}</select></Field>
		<Field label="Batch no."><input class="input" bind:value={item.batchNo} /></Field>
		<Field label="Expiry date"><input class="input" type="date" bind:value={item.expiryDate} /></Field>
		{#if !item.id}<Field label="Opening stock"><input class="input" type="number" min="0" bind:value={item.openingStock} /></Field>{/if}
		<div class="flex flex-col justify-end gap-2 pb-2 text-sm">
			<label class="flex items-center gap-2"><input type="checkbox" bind:checked={item.nhisCovered} /> On the NHIS drug list</label>
			{#if item.id}<label class="flex items-center gap-2"><input type="checkbox" bind:checked={item.active} /> Active (uncheck to retire)</label>{/if}
		</div>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (itemOpen = false)}>Cancel</button><button class="btn btn-primary" form="item" disabled={busy}>Save item</button>{/snippet}
</Modal>

<Modal open={!!restockFor} onclose={() => (restockFor = null)} title="Receive stock · {restockFor?.name ?? ''}" subtitle="Currently {restockFor?.quantity ?? 0} {restockFor?.unit ?? ''}" size="md">
	<form id="restock" class="grid gap-4 sm:grid-cols-2" onsubmit={restock}>
		<Field label="Quantity received" required><input class="input" type="number" min="1" bind:value={rs.quantity} required /></Field>
		<Field label="Supplier"><input class="input" bind:value={rs.supplier} /></Field>
		<Field label="Batch no."><input class="input" bind:value={rs.batchNo} /></Field>
		<Field label="Expiry date"><input class="input" type="date" min={todayISO()} bind:value={rs.expiryDate} /></Field>
		<Field label="Cost price per unit (₦)"><input class="input" type="number" min="0" step="0.01" bind:value={rs.costPrice} /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (restockFor = null)}>Cancel</button><button class="btn btn-primary" form="restock" disabled={busy}>Receive stock</button>{/snippet}
</Modal>

<Modal open={!!adjFor} onclose={() => (adjFor = null)} title="Transfer stocks · {adjFor?.name ?? ''}" subtitle="Currently {adjFor?.quantity ?? 0} {adjFor?.unit ?? ''}" size="md">
	<form id="adj" class="space-y-4" onsubmit={adjust}>
		<div class="flex flex-wrap gap-2">
			<button type="button" class={['chip', adj.type === 'transfer' && 'chip-active']} onclick={() => (adj.type = 'transfer')}><ArrowRightLeft size={13} /> Transfer to department</button>
			<button type="button" class={['chip', adj.type === 'expired' && 'chip-active']} onclick={() => (adj.type = 'expired')}><Trash2 size={13} /> Write off (expired / damaged)</button>
			<button type="button" class={['chip', adj.type === 'adjustment' && 'chip-active']} onclick={() => (adj.type = 'adjustment')}>Count correction</button>
		</div>
		{#if adj.type === 'transfer'}<Field label="Receiving department" required><select class="input select" bind:value={adj.department}>{#each HOSPITAL_DEPARTMENTS as d (d)}<option>{d}</option>{/each}</select></Field>{/if}
		<Field label="Quantity" required hint={adj.type === 'adjustment' ? 'Positive adds stock, negative removes it.' : 'Removed from pharmacy stock.'}><input class="input" type="number" bind:value={adj.quantity} required /></Field>
		<Field label="Reason" required><input class="input" bind:value={adj.note} required /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (adjFor = null)}>Cancel</button><button class="btn btn-primary" form="adj" disabled={busy}>Save</button>{/snippet}
</Modal>

<Modal open={!!histFor} onclose={() => (histFor = null)} title="Stock history · {histFor?.name ?? ''}" size="lg">
	{#if !moves.data}<Loading rows={4} />{:else if !moves.data.length}<p class="text-sm text-slate-500">No movements yet.</p>{:else}
		<div class="overflow-x-auto"><table class="table">
			<thead><tr><th>When</th><th>Type</th><th>Change</th><th>Balance</th><th>Note</th><th>By</th></tr></thead>
			<tbody>{#each moves.data as m (m._id)}<tr><td class="text-xs text-slate-500">{dateTime(m._creationTime)}</td><td class="capitalize">{m.type}</td><td class={['font-semibold', m.quantity < 0 ? 'text-rose-600' : 'text-emerald-600']}>{m.quantity > 0 ? '+' : ''}{m.quantity}</td><td>{m.balance}</td><td class="text-sm">{m.note ?? ''}</td><td class="text-sm">{m.byName}</td></tr>{/each}</tbody>
		</table></div>
	{/if}
</Modal>

<Modal bind:open={reqOpen} title="Request stock from the pharmacy" size="lg">
	<form id="req" class="space-y-4" onsubmit={sendRequest}>
		<Field label="Requesting department" required><select class="input select" bind:value={req.department}>{#each HOSPITAL_DEPARTMENTS as d (d)}<option>{d}</option>{/each}</select></Field>
		{#each req.items as it, i (i)}
			<div class="flex gap-2">
				<select class="input select" bind:value={it.drugId}><option value="">Select item…</option>{#each drugs as d (d._id)}<option value={d._id}>{d.name} ({d.quantity} {d.unit})</option>{/each}</select>
				<input class="input w-28" type="number" min="1" bind:value={it.quantity} placeholder="Qty" />
				{#if req.items.length > 1}<button type="button" class="btn btn-ghost" aria-label="Remove" onclick={() => req.items.splice(i, 1)}><Trash2 size={15} /></button>{/if}
			</div>
		{/each}
		<button type="button" class="btn btn-ghost btn-sm" onclick={() => req.items.push({ drugId: '', quantity: 0 })}><Plus size={14} /> Add another item</button>
		<Field label="Note"><input class="input" bind:value={req.note} /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (reqOpen = false)}>Cancel</button><button class="btn btn-primary" form="req" disabled={busy}>Send request</button>{/snippet}
</Modal>
