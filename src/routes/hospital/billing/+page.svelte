<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Ban, Plus, Receipt, ShieldCheck, Wallet } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { dateTime, naira } from '#lib/utils/format.ts';
	import { BILL_CATEGORIES, BILL_STATUS, CLAIM_STATUS, PAYERS, label, tone, type BillCategory, type Payer } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import PatientPicker, { type PickedPatient } from '#lib/components/domain/PatientPicker.svelte';
	import BillCard from '#lib/components/hospital/BillCard.svelte';
	import PayerFields from '#lib/components/hospital/PayerFields.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const isAdmin = $derived(['super_admin', 'hospital_admin'].includes(viewer().role));
	const canCash = $derived(['super_admin', 'hospital_admin', 'records_officer', 'nhis_officer'].includes(viewer().role));
	let payer = $state('');
	const q = useQuery(api.hospital.billing.bills, () => withToken({ payer: payer || undefined }));
	const services = useQuery(api.hospital.billing.services, () => withToken({}));
	let tab = $state('outstanding');
	let term = $state('');
	const rows = $derived(q.data ?? []);
	const owing = (b: (typeof rows)[number]) => Math.max(0, b.patientTotal - b.amountPaid);
	const toRefund = (b: (typeof rows)[number]) => (b.status === 'void' ? 0 : Math.max(0, Math.round((b.amountPaid - b.patientTotal) * 100) / 100));
	const filtered = $derived(
		rows.filter((b) => (tab === 'all' || (tab === 'outstanding' ? ['open', 'part_paid'].includes(b.status) && owing(b) > 0 : tab === 'refund' ? toRefund(b) > 0 : b.status === tab)) && (!term || `${b.patientName} ${b.patientNo} ${b.billNo}`.toLowerCase().includes(term.toLowerCase())))
	);
	const live = $derived(rows.filter((b) => b.status !== 'void'));
	const totalOwed = $derived(live.reduce((s, b) => s + owing(b), 0));
	const collected = $derived(live.reduce((s, b) => s + b.amountPaid, 0));
	const insurer = $derived(live.reduce((s, b) => s + b.coveredTotal, 0));

	const billId = $derived(page.url.searchParams.get('bill'));
	const one = useQuery(api.hospital.billing.bill, () => (billId ? { token: tok(), id: billId as Id<'hospitalBills'> } : 'skip'));
	const openBill = (id: string) => goto(`?bill=${id}`, { replace: true, reset: false });
	const close = () => goto('/hospital/billing', { replace: true, reset: false });

	async function voidBill() {
		const reason = prompt('Reason for voiding this bill?');
		if (!reason) return;
		try {
			await client.mutation(api.hospital.billing.voidBill, { token: tok(), id: billId as Id<'hospitalBills'>, reason });
			toast.success('Bill voided');
		} catch (e) {
			toast.error(e);
		}
	}

	// New bill (walk-in services, e.g. dressing, injection, procedure)
	let newOpen = $state(false);
	let patient = $state<PickedPatient | null>(null);
	let nbPayer = $state<Payer>('self');
	let enrolmentId = $state('');
	let picks = $state<{ serviceId: string; quantity: number }[]>([{ serviceId: '', quantity: 1 }]);
	let custom = $state({ description: '', category: 'other' as BillCategory, quantity: 1, unitPrice: 0 });
	let busy = $state(false);
	async function createBill(e: SubmitEvent) {
		e.preventDefault();
		if (!patient) return toast.error('Select the patient.');
		busy = true;
		try {
			const id = await client.mutation(api.hospital.billing.addCharges, {
				token: tok(),
				patientId: patient._id as Id<'patients'>,
				payer: nbPayer,
				enrolmentId: nbPayer === 'nhis' || nbPayer === 'hmo' ? ((enrolmentId || undefined) as Id<'enrolments'> | undefined) : undefined,
				services: picks.filter((p) => p.serviceId).map((p) => ({ serviceId: p.serviceId as Id<'hospitalServices'>, quantity: Number(p.quantity) })),
				custom: custom.description ? { ...custom, quantity: Number(custom.quantity), unitPrice: Number(custom.unitPrice) } : undefined
			});
			toast.success('Bill raised');
			newOpen = false;
			patient = null;
			picks = [{ serviceId: '', quantity: 1 }];
			custom = { description: '', category: 'other', quantity: 1, unitPrice: 0 };
			if (id) openBill(id);
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Billing & cashier · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Finance" title="Billing & Cashier" subtitle="Every visit and admission has one running bill. Insured lines are split between the patient (co-pay) and the HMO.">
	{#snippet actions()}{#if canCash}<button class="btn btn-primary" onclick={() => (newOpen = true)}><Plus size={16} /> New bill</button>{/if}{/snippet}
</PageHeader>

<div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
	<StatCard label="Outstanding from patients" value={naira(totalOwed, 0)} icon={Wallet} tone="rose" />
	<StatCard label="Collected" value={naira(collected, 0)} icon={Receipt} tone="emerald" />
	<StatCard label="Billed to insurers" value={naira(insurer, 0)} icon={ShieldCheck} tone="violet" href="/hospital/nhis/claims" />
	<StatCard label="Open bills" value={live.filter((b) => b.status !== 'paid').length} icon={Receipt} tone="amber" />
</div>

<div class="card">
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
		<Tabs bind:value={tab} tabs={[{ id: 'outstanding', label: 'Outstanding' }, { id: 'paid', label: 'Settled' }, { id: 'refund', label: 'Refund due', count: rows.filter((b) => toRefund(b) > 0).length }, { id: 'void', label: 'Void' }, { id: 'all', label: 'All', count: rows.length }]} />
		<div class="flex flex-wrap gap-2">
			<select class="input select w-44" bind:value={payer}><option value="">All payers</option>{#each Object.entries(PAYERS) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select>
			<SearchInput bind:value={term} placeholder="Patient or bill no." class="w-full sm:w-64" />
		</div>
	</div>
	{#if q.isLoading}<Loading rows={5} />{:else if !filtered.length}<EmptyState title="No bills here" icon={Receipt} />{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Bill</th><th>Patient</th><th>For</th><th>Payer</th><th class="text-right">Total</th><th class="text-right">Insurer</th><th class="text-right">Patient owes</th><th>Status</th></tr></thead>
				<tbody>
					{#each filtered as b (b._id)}
						<tr class="cursor-pointer" onclick={() => openBill(b._id)}>
							<td><p class="mono text-xs font-semibold">{b.billNo}</p><p class="text-[11px] text-slate-500">{dateTime(b._creationTime)}</p></td>
							<td><p class="font-semibold">{b.patientName}</p><p class="text-[11px] text-slate-500">{b.patientNo}</p></td>
							<td class="text-sm">{b.admissionId ? 'Admission' : b.visitId ? 'OPD visit' : 'Walk-in services'}<p class="text-[11px] text-slate-400">{b.lines.length} line(s)</p></td>
							<td class="text-sm">{PAYERS[b.payer]}</td>
							<td class="text-right font-semibold">{naira(b.subtotal, 0)}</td>
							<td class="text-right text-violet-700">{b.coveredTotal ? naira(b.coveredTotal, 0) : '—'}</td>
							<td class={['text-right font-semibold', toRefund(b) > 0 ? 'text-amber-600' : owing(b) > 0 ? 'text-rose-600' : 'text-emerald-600']}>{toRefund(b) > 0 ? `Refund ${naira(toRefund(b), 0)}` : naira(owing(b), 0)}</td>
							<td><Badge tone={tone(BILL_STATUS, b.status)}>{label(BILL_STATUS, b.status)}</Badge></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<Modal open={!!billId} onclose={close} title={one.data ? `${one.data.billNo} · ${one.data.patientName}` : 'Bill'} subtitle={one.data?.cover ? `${one.data.cover.hmo} · ${one.data.cover.plan} · ${one.data.cover.enroleeNo}` : one.data ? PAYERS[one.data.payer] : ''} size="xl">
	{#if !one.data}<Loading rows={4} />{:else}
		{#if one.data.claim}<p class="mb-3 text-sm">Claimed on <a class="mono font-semibold text-brand-600" href="/hospital/nhis/claims?claim={one.data.claim._id}">{one.data.claim.claimNo}</a> <Badge tone={tone(CLAIM_STATUS, one.data.claim.status)}>{label(CLAIM_STATUS, one.data.claim.status)}</Badge></p>{/if}
		<div class="flex flex-wrap gap-2 pb-3 text-sm">
			{#if one.data.visitId}<a class="chip" href="/hospital/opd/{one.data.visitId}">Open visit</a>{/if}
			{#if one.data.admissionId}<a class="chip" href="/hospital/ipd/{one.data.admissionId}">Open admission</a>{/if}
			<a class="chip" href="/hospital/patients/{one.data.patientId}">Patient chart</a>
		</div>
		<BillCard bill={one.data} title="Bill" patientName={one.data.patientName} />
	{/if}
	{#snippet footer()}
		{#if isAdmin && one.data && one.data.status !== 'void' && !one.data.amountPaid && !one.data.claim}<button class="btn btn-ghost text-rose-600" onclick={voidBill}><Ban size={15} /> Void bill</button>{/if}
		<button class="btn btn-primary" onclick={close}>Done</button>
	{/snippet}
</Modal>

<Modal bind:open={newOpen} title="New bill" subtitle="For services outside a visit or admission: injections, dressings, procedures, reports." size="lg">
	<form id="nb" class="space-y-5" onsubmit={createBill}>
		<Field label="Patient" required><PatientPicker bind:value={patient} /></Field>
		{#if patient}<PayerFields patientId={patient._id} bind:payer={nbPayer} bind:enrolmentId />{/if}
		<div>
			<p class="label">Services from the tariff</p>
			{#each picks as p, i (i)}
				<div class="mb-2 flex gap-2">
					<select class="input select" bind:value={p.serviceId}><option value="">Select service…</option>{#each services.data ?? [] as s (s._id)}<option value={s._id}>{s.name} · {naira(s.price, 0)}</option>{/each}</select>
					<input class="input w-24" type="number" min="1" bind:value={p.quantity} />
				</div>
			{/each}
			<button type="button" class="btn btn-ghost btn-sm" onclick={() => picks.push({ serviceId: '', quantity: 1 })}><Plus size={14} /> Add service</button>
		</div>
		<div class="rounded-2xl border border-dashed border-slate-200 p-4">
			<p class="label">Or a custom charge</p>
			<div class="grid gap-3 sm:grid-cols-4">
				<input class="input sm:col-span-2" bind:value={custom.description} placeholder="Description" />
				<select class="input select" bind:value={custom.category}>{#each Object.entries(BILL_CATEGORIES) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select>
				<input class="input" type="number" min="0" bind:value={custom.unitPrice} placeholder="Price ₦" />
			</div>
		</div>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (newOpen = false)}>Cancel</button><button class="btn btn-primary" form="nb" disabled={busy}>Raise bill</button>{/snippet}
</Modal>
