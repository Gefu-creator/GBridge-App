<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Plus, Printer, Receipt, Trash2, Undo2, Wallet } from '@lucide/svelte';
	import { api, type Doc, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { naira, dateTime } from '#lib/utils/format.ts';
	import { PAYMENT_METHODS } from '#convex/lib/constants.ts';
	import { BILL_CATEGORIES, BILL_STATUS, PAYERS, label, tone } from '#convex/lib/hospital.ts';
	import Badge from '../ui/Badge.svelte';
	import Modal from '../ui/Modal.svelte';
	import Field from '../ui/Field.svelte';

	let { bill, title = 'Bill', patientName = '' }: { bill: Doc<'hospitalBills'> | null | undefined; title?: string; patientName?: string } = $props();
	const client = useConvexClient();
	const viewer = useViewer();
	const role = $derived(viewer().role);
	const canCash = $derived(['super_admin', 'hospital_admin', 'records_officer', 'nhis_officer'].includes(role));
	const isAdmin = $derived(['super_admin', 'hospital_admin'].includes(role));
	const services = useQuery(api.hospital.billing.services, () => ({ token: tok() }));

	const balance = $derived(bill ? Math.max(0, Math.round((bill.patientTotal - bill.amountPaid) * 100) / 100) : 0);
	const refundDue = $derived(bill && bill.status !== 'void' ? Math.max(0, Math.round((bill.amountPaid - bill.patientTotal) * 100) / 100) : 0);
	let payOpen = $state(false);
	let refundOpen = $state(false);
	let refund = $state({ amount: null as number | null, method: 'Cash', reason: '', reference: '' });
	let pay = $state({ amount: 0, method: 'Cash', reference: '' });
	let addOpen = $state(false);
	let svc = $state<{ serviceId: string; quantity: number }>({ serviceId: '', quantity: 1 });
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

	async function submitPay(e: SubmitEvent) {
		e.preventDefault();
		if (await run(() => client.mutation(api.hospital.billing.pay, { token: tok(), id: bill!._id, amount: Number(pay.amount), method: pay.method, reference: pay.reference || undefined }), 'Payment recorded')) payOpen = false;
	}
	async function submitRefund(e: SubmitEvent) {
		e.preventDefault();
		if (await run(() => client.mutation(api.hospital.billing.refund, { token: tok(), id: bill!._id, amount: Number(refund.amount), method: refund.method, reason: refund.reason, reference: refund.reference || undefined }), 'Refund recorded')) refundOpen = false;
	}
	async function submitAdd(e: SubmitEvent) {
		e.preventDefault();
		if (await run(() => client.mutation(api.hospital.billing.addCharges, { token: tok(), billId: bill!._id, services: [{ serviceId: svc.serviceId as Id<'hospitalServices'>, quantity: Number(svc.quantity) }] }), 'Charge added')) {
			addOpen = false;
			svc = { serviceId: '', quantity: 1 };
		}
	}
	async function removeLine(i: number) {
		const reason = prompt('Reason for removing this charge?');
		if (reason) await run(() => client.mutation(api.hospital.billing.removeLine, { token: tok(), id: bill!._id, index: i, reason }), 'Charge removed');
	}
	function print() {
		if (!bill) return;
		const w = window.open('', '_blank', 'width=760,height=900');
		if (!w) return;
		const rows = bill.lines.map((l) => `<tr><td>${l.description}</td><td>${BILL_CATEGORIES[l.category]}</td><td style="text-align:right">${l.quantity}</td><td style="text-align:right">${naira(l.amount)}</td><td style="text-align:right">${naira(l.covered)}</td><td style="text-align:right">${naira(l.patient)}</td></tr>`).join('');
		w.document.write(`<html><head><title>${bill.billNo}</title><style>body{font-family:system-ui;padding:32px;color:#0f172a}table{width:100%;border-collapse:collapse;font-size:13px}td,th{border-bottom:1px solid #e2e8f0;padding:8px;text-align:left}h1{margin:0;font-size:20px}.muted{color:#64748b;font-size:12px}</style></head><body><h1>GBridge General Hospital</h1><p class="muted">Patient bill ${bill.billNo} · ${new Date(bill._creationTime).toLocaleString('en-NG')}</p><p><b>${patientName}</b> · Payer: ${PAYERS[bill.payer]}</p><table><thead><tr><th>Item</th><th>Category</th><th style="text-align:right">Qty</th><th style="text-align:right">Amount</th><th style="text-align:right">Insurer</th><th style="text-align:right">Patient</th></tr></thead><tbody>${rows}</tbody></table><p style="text-align:right">Total ${naira(bill.subtotal)} · Insurer ${naira(bill.coveredTotal)} · Patient ${naira(bill.patientTotal)} · Paid ${naira(bill.amountPaid)} · <b>${refundDue ? `Refund due ${naira(refundDue)}` : `Balance ${naira(balance)}`}</b></p><script>window.print()<\/script></body></html>`);
		w.document.close();
	}
</script>

<div class="card overflow-hidden">
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
		<div class="flex items-center gap-3">
			<span class="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-600"><Receipt size={18} /></span>
			<div>
				<p class="section-title">{title}</p>
				{#if bill}<p class="text-xs text-slate-500"><span class="mono">{bill.billNo}</span> · {PAYERS[bill.payer]}</p>{/if}
			</div>
		</div>
		{#if bill}
			<div class="flex flex-wrap items-center gap-2">
				<Badge tone={tone(BILL_STATUS, bill.status)} dot>{label(BILL_STATUS, bill.status)}</Badge>
				<button class="btn btn-ghost btn-sm" onclick={print}><Printer size={14} /> Print</button>
				{#if bill.status !== 'void' && !bill.claimId}<button class="btn btn-outline btn-sm" onclick={() => (addOpen = true)}><Plus size={14} /> Add charge</button>{/if}
				{#if isAdmin && bill.amountPaid > 0 && bill.status !== 'void'}<button class={['btn btn-sm', refundDue ? 'btn-primary' : 'btn-ghost']} onclick={() => { refund = { amount: refundDue || null, method: 'Cash', reason: '', reference: '' }; refundOpen = true; }}><Undo2 size={14} /> Refund</button>{/if}
				{#if canCash && balance > 0 && bill.status !== 'void'}<button class="btn btn-primary btn-sm" onclick={() => { pay = { amount: balance, method: 'Cash', reference: '' }; payOpen = true; }}><Wallet size={14} /> Take payment</button>{/if}
			</div>
		{/if}
	</div>
	{#if !bill}
		<p class="px-5 py-6 text-sm text-slate-500">No charges yet.</p>
	{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Item</th><th class="text-right">Qty</th><th class="text-right">Amount</th><th class="text-right">Insurer</th><th class="text-right">Patient</th>{#if isAdmin && !bill.claimId}<th></th>{/if}</tr></thead>
				<tbody>
					{#each bill.lines as l, i (i)}
						<tr>
							<td><p class="font-medium text-slate-800">{l.description}</p><p class="text-[11px] text-slate-400">{BILL_CATEGORIES[l.category]} · {dateTime(l.at)}</p></td>
							<td class="text-right">{l.quantity}</td>
							<td class="text-right">{naira(l.amount)}</td>
							<td class="text-right text-emerald-700">{l.covered ? naira(l.covered) : '—'}</td>
							<td class="text-right font-semibold">{naira(l.patient)}</td>
							{#if isAdmin && !bill.claimId}<td class="w-8"><button class="btn btn-ghost p-1.5 text-slate-400 hover:text-rose-600" title="Remove charge" onclick={() => removeLine(i)}><Trash2 size={14} /></button></td>{/if}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="grid gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-4 text-sm sm:grid-cols-4">
			<div><p class="text-xs text-slate-500">Total charges</p><p class="font-bold">{naira(bill.subtotal)}</p></div>
			<div><p class="text-xs text-slate-500">Insurer pays</p><p class="font-bold text-emerald-700">{naira(bill.coveredTotal)}</p></div>
			<div><p class="text-xs text-slate-500">Patient pays (paid)</p><p class="font-bold">{naira(bill.patientTotal)} <span class="text-xs font-normal text-slate-500">({naira(bill.amountPaid)})</span></p></div>
			{#if refundDue}
				<div><p class="text-xs text-slate-500">Refund due to patient</p><p class="text-lg font-extrabold text-amber-600">{naira(refundDue)}</p></div>
			{:else}
				<div><p class="text-xs text-slate-500">Balance due</p><p class={['text-lg font-extrabold', balance > 0 ? 'text-rose-600' : 'text-emerald-700']}>{naira(balance)}</p></div>
			{/if}
		</div>
		{#if bill.payments.length}
			<div class="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
				{#each bill.payments as p, i (i)}<p>{dateTime(p.at)} · {p.method} · <span class="mono">{p.reference}</span> · <b class={p.amount < 0 ? 'text-amber-600' : 'text-slate-700'}>{p.amount < 0 ? 'Refunded ' : ''}{naira(Math.abs(p.amount))}</b> by {p.byName}</p>{/each}
			</div>
		{/if}
	{/if}
</div>

<Modal bind:open={payOpen} title="Take payment" subtitle={bill ? `${bill.billNo} · balance ${naira(balance)}` : ''} size="sm">
	<form id="hb-pay" class="space-y-4" onsubmit={submitPay}>
		<Field label="Amount (₦)" required><input class="input" type="number" step="0.01" min="1" max={balance} bind:value={pay.amount} required /></Field>
		<Field label="Method" required><select class="input select" bind:value={pay.method}>{#each PAYMENT_METHODS.filter((m) => m !== 'HMO / Insurance') as m (m)}<option>{m}</option>{/each}</select></Field>
		<Field label="Reference" hint="POS slip, transfer reference or receipt number"><input class="input" bind:value={pay.reference} /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (payOpen = false)}>Cancel</button><button class="btn btn-primary" form="hb-pay" disabled={busy}>Record payment</button>{/snippet}
</Modal>

<Modal bind:open={refundOpen} title="Record refund" subtitle={bill ? `${bill.billNo} · paid ${naira(bill.amountPaid)}${refundDue ? ` · refund due ${naira(refundDue)}` : ''}` : ''} size="sm">
	<form id="hb-refund" class="space-y-4" onsubmit={submitRefund}>
		<Field label="Amount returned (₦)" required hint="Record this once the money has been given back."><input class="input" type="number" step="0.01" min="0.01" max={bill?.amountPaid} bind:value={refund.amount} required /></Field>
		<Field label="Method" required><select class="input select" bind:value={refund.method}>{#each PAYMENT_METHODS.filter((m) => m !== 'HMO / Insurance') as m (m)}<option>{m}</option>{/each}</select></Field>
		<Field label="Reason" required><input class="input" bind:value={refund.reason} required /></Field>
		<Field label="Reference" hint="Transfer reference or receipt number"><input class="input" bind:value={refund.reference} /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (refundOpen = false)}>Cancel</button><button class="btn btn-primary" form="hb-refund" disabled={busy}>Record refund</button>{/snippet}
</Modal>

<Modal bind:open={addOpen} title="Add charge" subtitle="From the hospital service tariff" size="sm">
	<form id="hb-add" class="space-y-4" onsubmit={submitAdd}>
		<Field label="Service" required>
			<select class="input select" bind:value={svc.serviceId} required>
				<option value="">Select service…</option>
				{#each services.data ?? [] as s (s._id)}<option value={s._id}>{s.name} — {naira(s.price, 0)}{s.nhisCovered ? '' : ' (not on NHIS)'}</option>{/each}
			</select>
		</Field>
		<Field label="Quantity" required><input class="input" type="number" min="1" bind:value={svc.quantity} /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (addOpen = false)}>Cancel</button><button class="btn btn-primary" form="hb-add" disabled={busy}>Add to bill</button>{/snippet}
</Modal>
