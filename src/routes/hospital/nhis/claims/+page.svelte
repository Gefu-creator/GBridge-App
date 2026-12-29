<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { FilePlus2, FileStack, Printer, Send } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { date, dateTime, naira } from '#lib/utils/format.ts';
	import { CLAIM_STATUS, HOSPITAL_NAME, HOSPITAL_NHIA_CODE, label, tone, type ClaimStatus } from '#convex/lib/hospital.ts';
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
	const canAct = $derived(['super_admin', 'hospital_admin', 'nhis_officer'].includes(viewer().role));
	let hmoId = $state('');
	const q = useQuery(api.hospital.nhis.claims, () => withToken({ hmoId: (hmoId || undefined) as Id<'hmos'> | undefined }));
	const unclaimed = useQuery(api.hospital.nhis.unclaimed, () => withToken());
	const hmos = useQuery(api.hospital.nhis.hmos, () => withToken());
	let tab = $state(page.url.searchParams.get('tab') ?? 'claims');
	let status = $state(page.url.searchParams.get('status') ?? '');
	let term = $state('');
	let selected = $state<string[]>([]);
	const rows = $derived((q.data ?? []).filter((c) => (!status || c.status === status) && (!term || `${c.claimNo} ${c.patientName} ${c.enroleeNo} ${c.paCode ?? ''}`.toLowerCase().includes(term.toLowerCase()))));
	const drafts = $derived(rows.filter((c) => c.status === 'draft' || c.status === 'queried'));
	let busy = $state(false);

	async function createClaim(billId: Id<'hospitalBills'>) {
		busy = true;
		try {
			const id = await client.mutation(api.hospital.nhis.createClaim, { token: tok(), billId });
			toast.success('Draft claim created');
			tab = 'claims';
			openClaim(id);
		} catch (e) {
			toast.error(e);
		} finally {
			busy = false;
		}
	}
	async function submitSelected() {
		busy = true;
		try {
			await client.mutation(api.hospital.nhis.moveClaim, { token: tok(), ids: selected as Id<'claims'>[], to: 'submitted', note: 'Batch submission' });
			toast.success(`${selected.length} claim(s) submitted`);
			selected = [];
		} catch (e) {
			toast.error(e);
		} finally {
			busy = false;
		}
	}

	const claimId = $derived(page.url.searchParams.get('claim'));
	const one = useQuery(api.hospital.nhis.claim, () => (claimId ? { token: tok(), id: claimId as Id<'claims'> } : 'skip'));
	const openClaim = (id: string) => goto(`?claim=${id}`, { replace: true, reset: false });
	const close = () => goto('/hospital/nhis/claims', { replace: true, reset: false });
	let to = $state<ClaimStatus | ''>('');
	let mv = $state({ note: '', approvedAmount: 0, paidAmount: 0 });
	$effect(() => {
		if (one.data) {
			to = one.data.next[0] ?? '';
			const due = (one.data.approvedAmount ?? one.data.amount) - one.data.paidAmount;
			mv = { note: '', approvedAmount: one.data.amount, paidAmount: due };
		}
	});
	async function move(e: SubmitEvent) {
		e.preventDefault();
		const target = to;
		if (!target || !one.data) return;
		busy = true;
		try {
			await client.mutation(api.hospital.nhis.moveClaim, { token: tok(), ids: [one.data._id], to: target, note: mv.note || undefined, approvedAmount: target === 'approved' ? Number(mv.approvedAmount) : undefined, paidAmount: target === 'paid' || target === 'part_paid' ? Number(mv.paidAmount) : undefined });
			toast.success(`Claim moved to ${label(CLAIM_STATUS, target)}`);
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	function print() {
		const c = one.data;
		if (!c) return;
		const w = window.open('', '_blank', 'width=820,height=900');
		if (!w) return;
		const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
		w.document.write(`<html><head><title>${esc(c.claimNo)}</title><style>body{font-family:system-ui,sans-serif;padding:32px;color:#0f172a}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border:1px solid #cbd5e1;padding:6px 8px;font-size:13px;text-align:left}th{background:#f1f5f9}.r{text-align:right}h1{margin:0;font-size:20px}small{color:#64748b}</style></head><body>
<h1>${esc(HOSPITAL_NAME)}</h1><small>NHIA facility code ${esc(HOSPITAL_NHIA_CODE)} · Claim form</small>
<table><tr><th>Claim no.</th><td>${esc(c.claimNo)}</td><th>Batch</th><td>${esc(c.batch)}</td></tr>
<tr><th>Insurer</th><td>${esc(c.hmo?.name)}</td><th>Plan</th><td>${esc(c.planName)}</td></tr>
<tr><th>Enrolee</th><td>${esc(c.patientName)}</td><th>Enrolee no.</th><td>${esc(c.enroleeNo)}</td></tr>
<tr><th>Service date</th><td>${esc(date(c.serviceDate))}</td><th>PA code</th><td>${esc(c.paCode ?? '—')}</td></tr>
<tr><th>Diagnosis</th><td colspan="3">${esc(c.diagnosis ?? '—')}</td></tr></table>
<table><tr><th>Service</th><th>Category</th><th class="r">Qty</th><th class="r">Unit</th><th class="r">Amount (₦)</th></tr>
${c.lines.map((l) => `<tr><td>${esc(l.description)}</td><td>${esc(l.category)}</td><td class="r">${l.quantity}</td><td class="r">${l.unitPrice.toLocaleString()}</td><td class="r">${l.amount.toLocaleString()}</td></tr>`).join('')}
<tr><th colspan="4" class="r">Total claimed</th><th class="r">${c.amount.toLocaleString()}</th></tr></table>
<p style="margin-top:48px">Medical Director: ____________________ &nbsp; Date: __________</p></body></html>`);
		w.document.close();
		w.print();
	}
</script>

<svelte:head><title>Claims · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="NHIS & Insurance" title="Claims" info="Insured bill lines become claims. Select claims and submit them as one monthly batch; then record the HMO’s vetting result, any query, and the payment." subtitle="Turn insured bills into claims, submit them in monthly batches and track vetting, queries and payment.">
	{#snippet actions()}{#if canAct && selected.length}<button class="btn btn-primary" disabled={busy} onclick={submitSelected}><Send size={16} /> Submit {selected.length} claim(s)</button>{/if}{/snippet}
</PageHeader>

<div class="mb-4"><Tabs bind:value={tab} tabs={[{ id: 'claims', label: 'Claims', count: q.data?.length ?? 0 }, { id: 'unclaimed', label: 'Ready to claim', count: unclaimed.data?.length ?? 0 }]} /></div>

{#if tab === 'unclaimed'}
	<div class="card">
		{#if !unclaimed.data}<Loading rows={4} />{:else if !unclaimed.data.length}<EmptyState title="Everything is claimed" body="Insured bills appear here once a visit is finished or a patient is discharged." icon={FileStack} />{:else}
			<div class="overflow-x-auto"><table class="table">
				<thead><tr><th>Bill</th><th>Patient</th><th>Insurer</th><th class="text-right">Insurer share</th><th>For</th><th></th></tr></thead>
				<tbody>
					{#each unclaimed.data as b (b._id)}
						<tr>
							<td><a class="mono text-xs font-semibold text-brand-600" href="/hospital/billing?bill={b._id}">{b.billNo}</a><p class="text-[11px] text-slate-500">{dateTime(b._creationTime)}</p></td>
							<td><p class="font-semibold">{b.patientName}</p><p class="mono text-[11px] text-slate-500">{b.enroleeNo}</p></td>
							<td class="text-sm">{b.hmoName}</td>
							<td class="text-right font-semibold text-green-700">{naira(b.coveredTotal, 0)}</td>
							<td class="text-sm">{b.admissionId ? 'Admission' : b.visitId ? 'OPD visit' : 'Services'}{#if b.stillAdmitted}<p class="text-[11px] text-amber-600">Still admitted</p>{:else if b.stillInVisit}<p class="text-[11px] text-amber-600">Visit in progress</p>{/if}</td>
							<td class="text-right">{#if canAct}<button class="btn btn-outline btn-sm" disabled={busy || b.stillAdmitted || b.stillInVisit} onclick={() => createClaim(b._id)}><FilePlus2 size={14} /> Create claim</button>{/if}</td>
						</tr>
					{/each}
				</tbody>
			</table></div>
		{/if}
	</div>
{:else}
	<div class="card">
		<div class="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
			<select class="input select w-56" bind:value={hmoId}><option value="">All insurers</option>{#each hmos.data ?? [] as h (h._id)}<option value={h._id}>{h.name}</option>{/each}</select>
			<select class="input select w-44" bind:value={status}><option value="">Any status</option>{#each Object.entries(CLAIM_STATUS) as [k, s] (k)}<option value={k}>{s.label}</option>{/each}</select>
			<SearchInput bind:value={term} placeholder="Claim no., patient, enrolee or PA" class="ml-auto w-full sm:w-72" />
		</div>
		{#if q.isLoading}<Loading rows={5} />{:else if !rows.length}<EmptyState title="No claims" icon={FileStack} />{:else}
			<div class="overflow-x-auto">
				<table class="table">
					<thead><tr>
						<th>{#if canAct && drafts.length}<input type="checkbox" aria-label="Select all drafts" checked={selected.length === drafts.length} onchange={(e) => (selected = e.currentTarget.checked ? drafts.map((c) => c._id) : [])} />{/if}</th>
						<th>Claim</th><th>Patient</th><th>Insurer</th><th>Service date</th><th class="text-right">Claimed</th><th class="text-right">Approved</th><th class="text-right">Paid</th><th>Status</th>
					</tr></thead>
					<tbody>
						{#each rows as c (c._id)}
							<tr class="cursor-pointer" onclick={() => openClaim(c._id)}>
								<td onclick={(e) => e.stopPropagation()}>{#if canAct && (c.status === 'draft' || c.status === 'queried')}<input type="checkbox" aria-label="Select {c.claimNo}" bind:group={selected} value={c._id} />{/if}</td>
								<td><p class="mono text-xs font-semibold">{c.claimNo}</p><p class="text-[11px] text-slate-500">Batch {c.batch}{c.paCode ? ` · PA ${c.paCode}` : ''}</p></td>
								<td><p class="font-semibold">{c.patientName}</p><p class="mono text-[11px] text-slate-500">{c.enroleeNo}</p></td>
								<td class="text-sm">{c.hmoName}</td>
								<td class="text-sm">{date(c.serviceDate)}</td>
								<td class="text-right font-semibold">{naira(c.amount, 0)}</td>
								<td class="text-right">{c.approvedAmount != null ? naira(c.approvedAmount, 0) : '—'}</td>
								<td class="text-right text-emerald-700">{c.paidAmount ? naira(c.paidAmount, 0) : '—'}</td>
								<td><Badge tone={tone(CLAIM_STATUS, c.status)}>{label(CLAIM_STATUS, c.status)}</Badge></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</div>
{/if}

<Modal open={!!claimId} onclose={close} title={one.data ? `${one.data.claimNo} · ${one.data.patientName}` : 'Claim'} subtitle={one.data ? `${one.data.hmo?.name ?? ''} · ${one.data.planName ?? ''} · ${one.data.enroleeNo ?? ''}` : ''} size="xl">
	{#if !one.data}<Loading rows={4} />{:else}
		{const c = $derived(one.data)}
		<div class="mb-4 flex flex-wrap items-center gap-2 text-sm">
			<Badge tone={tone(CLAIM_STATUS, c.status)} dot>{label(CLAIM_STATUS, c.status)}</Badge>
			<span class="chip">Service {date(c.serviceDate)}</span>
			{#if c.paCode}<span class="chip">PA {c.paCode}</span>{/if}
			{#if c.billNo}<a class="chip" href="/hospital/billing?bill={c.billId}">Bill {c.billNo}</a>{/if}
			<button class="btn btn-ghost btn-sm ml-auto" onclick={print}><Printer size={14} /> Print claim form</button>
		</div>
		{#if c.diagnosis}<p class="mb-3 text-sm"><b>Diagnosis:</b> {c.diagnosis}</p>{/if}
		<div class="overflow-x-auto"><table class="table">
			<thead><tr><th>Service</th><th>Category</th><th class="text-right">Qty</th><th class="text-right">Amount</th></tr></thead>
			<tbody>
				{#each c.lines as l, i (i)}<tr><td>{l.description}</td><td class="text-sm capitalize">{l.category}</td><td class="text-right">{l.quantity}</td><td class="text-right">{naira(l.amount, 0)}</td></tr>{/each}
				<tr><td colspan="3" class="text-right font-bold">Total claimed</td><td class="text-right font-bold">{naira(c.amount, 0)}</td></tr>
				{#if c.approvedAmount != null}<tr><td colspan="3" class="text-right">Approved</td><td class="text-right">{naira(c.approvedAmount, 0)}</td></tr>{/if}
				<tr><td colspan="3" class="text-right">Paid</td><td class="text-right text-emerald-700">{naira(c.paidAmount, 0)}</td></tr>
			</tbody>
		</table></div>
		<div class="mt-5 grid gap-5 md:grid-cols-2">
			<div>
				<p class="section-title mb-2">History</p>
				{#each c.history as h, i (i)}<p class="border-b border-slate-100 py-1.5 text-xs"><Badge tone={tone(CLAIM_STATUS, h.status)}>{label(CLAIM_STATUS, h.status)}</Badge> {dateTime(h.at)} · {h.by}{h.note ? ` — ${h.note}` : ''}</p>{/each}
			</div>
			{#if canAct && c.next.length}
				<form class="space-y-3 rounded-2xl bg-slate-50 p-4" onsubmit={move}>
					<p class="section-title">Update status</p>
					<div class="flex flex-wrap gap-2">{#each c.next as n (n)}<button type="button" class={['chip', to === n && 'chip-active']} onclick={() => (to = n)}>{label(CLAIM_STATUS, n)}</button>{/each}</div>
					{#if to === 'approved'}<Field label="Approved amount (₦)"><input class="input" type="number" min="0" bind:value={mv.approvedAmount} /></Field>{/if}
					{#if to === 'paid' || to === 'part_paid'}<Field label="Amount received (₦)"><input class="input" type="number" min="0" bind:value={mv.paidAmount} /></Field>{/if}
					<Field label="Note" required={to === 'queried' || to === 'rejected'}><input class="input" bind:value={mv.note} placeholder={to === 'queried' ? 'What did the HMO query?' : ''} /></Field>
					<button class="btn btn-primary w-full" disabled={busy || !to}>Move to {label(CLAIM_STATUS, to)}</button>
				</form>
			{/if}
		</div>
	{/if}
</Modal>
