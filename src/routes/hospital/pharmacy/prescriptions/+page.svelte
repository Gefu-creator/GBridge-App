<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { AlertTriangle, Pill, Plus } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { dateTime, naira } from '#lib/utils/format.ts';
	import { FREQUENCIES, PAYERS, RX_STATUS, label, tone } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const role = $derived(viewer().role);
	const canDispense = $derived(['super_admin', 'hospital_admin', 'pharmacist'].includes(role));
	const canPrescribe = $derived(['super_admin', 'hospital_admin', 'doctor'].includes(role));
	const q = useQuery(api.hospital.pharmacy.prescriptions, () => withToken({}));
	let tab = $state('pending');
	let term = $state('');
	const rows = $derived(q.data ?? []);
	const c = (s: string) => rows.filter((r) => r.status === s).length;
	const filtered = $derived(rows.filter((r) => (tab === 'all' || r.status === tab) && (!term || `${r.patientName} ${r.patientNo} ${r.rxNo} ${r.prescriberName}`.toLowerCase().includes(term.toLowerCase()))));

	const rxId = $derived(page.url.searchParams.get('rx'));
	const rx = useQuery(api.hospital.pharmacy.prescription, () => (rxId ? { token: tok(), id: rxId as Id<'prescriptions'> } : 'skip'));
	let qty = $state<number[]>([]);
	let loadedFor = '';
	$effect(() => {
		const d = rx.data;
		if (d && loadedFor !== d._id) {
			loadedFor = d._id;
			qty = d.items.map((i, n) => Math.max(0, Math.min(i.quantity - (i.dispensed ?? 0), d.stock[n] ?? i.quantity)));
		}
	});
	const open = (id: string) => goto(`?rx=${id}`, { replace: true, reset: false });
	const close = () => {
		loadedFor = '';
		goto('/hospital/pharmacy/prescriptions', { replace: true, reset: false });
	};
	let busy = $state(false);
	async function dispense() {
		busy = true;
		try {
			await client.mutation(api.hospital.pharmacy.dispense, { token: tok(), id: rxId as Id<'prescriptions'>, quantities: qty.map(Number) });
			toast.success('Dispensed and charged to the bill');
			close();
		} catch (e) {
			toast.error(e);
		} finally {
			busy = false;
		}
	}
	async function cancel() {
		if (!confirm('Cancel this prescription?')) return;
		busy = true;
		try {
			await client.mutation(api.hospital.pharmacy.cancelPrescription, { token: tok(), id: rxId as Id<'prescriptions'> });
			toast.success('Prescription cancelled');
			close();
		} catch (e) {
			toast.error(e);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Prescriptions · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Pharmacy" title="Prescriptions" subtitle="Doctors’ orders waiting to be dispensed. Dispensing takes stock and bills the patient (and their insurer).">
	{#snippet actions()}{#if canPrescribe}<a class="btn btn-primary" href="/hospital/pharmacy/prescriptions/new"><Plus size={16} /> New Prescription</a>{/if}{/snippet}
</PageHeader>

<div class="mb-6 grid gap-4 sm:grid-cols-3">
	<StatCard label="Waiting to dispense" value={c('pending')} icon={Pill} tone="amber" />
	<StatCard label="Partially dispensed" value={c('partially_dispensed')} icon={Pill} tone="violet" />
	<StatCard label="Dispensed" value={c('dispensed')} icon={Pill} tone="emerald" />
</div>

<div class="card">
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
		<Tabs bind:value={tab} tabs={[{ id: 'pending', label: 'Pending', count: c('pending') }, { id: 'partially_dispensed', label: 'Partial', count: c('partially_dispensed') }, { id: 'dispensed', label: 'Dispensed', count: c('dispensed') }, { id: 'cancelled', label: 'Cancelled', count: c('cancelled') }, { id: 'all', label: 'All', count: rows.length }]} />
		<SearchInput bind:value={term} placeholder="Search patient, Rx no. or doctor" class="w-full sm:w-72" />
	</div>
	{#if q.isLoading}<Loading rows={5} />{:else if !filtered.length}<EmptyState title="No prescriptions here" icon={Pill} />{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Rx</th><th>Patient</th><th>Medications</th><th>Prescriber</th><th>Payer</th><th>Value</th><th>Status</th></tr></thead>
				<tbody>
					{#each filtered as r (r._id)}
						<tr class="cursor-pointer" onclick={() => open(r._id)}>
							<td><p class="mono text-xs font-semibold">{r.rxNo}</p><p class="text-[11px] text-slate-500">{dateTime(r._creationTime)}</p></td>
							<td><div class="flex items-center gap-3"><Avatar name={r.patientName} size="sm" /><div><p class="font-semibold">{r.patientName}</p><p class="text-[11px] text-slate-500">{r.patientNo}</p></div></div></td>
							<td class="max-w-72 text-sm">{r.items.map((i) => i.name).join(', ')}</td>
							<td class="text-sm">{r.prescriberName}<p class="text-[11px] text-slate-400">{r.admissionId ? 'In-patient' : 'Out-patient'}</p></td>
							<td class="text-sm">{PAYERS[r.payer]}</td>
							<td class="font-semibold">{naira(r.total, 0)}</td>
							<td><Badge tone={tone(RX_STATUS, r.status)}>{label(RX_STATUS, r.status)}</Badge></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<Modal open={!!rxId} onclose={close} title={rx.data ? `${rx.data.rxNo} · ${rx.data.patientName}` : 'Prescription'} subtitle={rx.data ? `${rx.data.prescriberName} · ${dateTime(rx.data._creationTime)} · ${PAYERS[rx.data.payer]}` : ''} size="xl">
	{#if !rx.data}<Loading rows={3} />{:else}
		{const d = $derived(rx.data)}
		{#if d.allergies}<div class="mb-4 flex items-center gap-2 rounded-2xl bg-rose-50 p-3 text-sm text-rose-800"><AlertTriangle size={16} /> Allergies: <b>{d.allergies}</b></div>{/if}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Medication</th><th>Directions</th><th>Ordered</th><th>Given</th><th>In stock</th>{#if canDispense && ['pending', 'partially_dispensed'].includes(d.status)}<th>Dispense now</th>{/if}<th class="text-right">Price</th></tr></thead>
				<tbody>
					{#each d.items as it, n (n)}
						{const left = $derived(it.quantity - (it.dispensed ?? 0))}
						<tr>
							<td class="font-semibold">{it.name}{#if !it.drugId}<p class="text-[11px] font-normal text-amber-600">Not in formulary — buy outside</p>{/if}</td>
							<td class="text-sm">{it.dosage} · {label(FREQUENCIES, it.frequency)} · {it.route} · {it.days} days</td>
							<td>{it.quantity}</td>
							<td>{it.dispensed ?? 0}</td>
							<td class={[d.stock[n] !== null && (d.stock[n] ?? 0) < left && 'font-semibold text-rose-600']}>{d.stock[n] ?? '—'}</td>
							{#if canDispense && ['pending', 'partially_dispensed'].includes(d.status)}
								<td>{#if it.drugId && left > 0}<input class="input w-24" type="number" min="0" max={left} bind:value={qty[n]} />{:else}<span class="text-xs text-slate-400">—</span>{/if}</td>
							{/if}
							<td class="text-right">{naira(it.unitPrice * it.quantity, 0)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if d.notes}<p class="mt-3 text-sm text-slate-600"><b>Notes:</b> {d.notes}</p>{/if}
		{#if d.dispensedByName}<p class="mt-2 text-xs text-slate-500">Last dispensed by {d.dispensedByName} · {dateTime(d.dispensedAt)}</p>{/if}
	{/if}
	{#snippet footer()}
		<button class="btn btn-ghost" onclick={close}>Close</button>
		{#if rx.data?.status === 'pending' && (canDispense || canPrescribe)}<button class="btn btn-outline text-rose-600" disabled={busy} onclick={cancel}>Cancel Rx</button>{/if}
		{#if canDispense && rx.data && ['pending', 'partially_dispensed'].includes(rx.data.status)}<button class="btn btn-primary" disabled={busy} onclick={dispense}>Dispense & bill</button>{/if}
	{/snippet}
</Modal>
