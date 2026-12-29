<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import {
		BadgePercent,
		Ban,
		Check,
		CircleCheck,
		Copy,
		CreditCard,
		Download,
		FlaskConical,
		Mail,
		MessageCircle,
		Pencil,
		Receipt,
		RefreshCcw,
		Send,
		ShieldCheck,
		Syringe,
		Undo2,
		Wallet
	} from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { CERTIFIER_ROLES, COUNCILS, ORDER_FLOW, PAYMENT_METHODS, PRIORITIES, SOURCES, type Role } from '#convex/lib/constants.ts';
	import { age, copy, date, dateTime, naira, statusLabel, waLink } from '#lib/utils/format.ts';
	import { invoicePdf } from '#lib/utils/pdf.ts';
	import PageHeader from '../ui/PageHeader.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import Badge from '../ui/Badge.svelte';
	import Modal from '../ui/Modal.svelte';
	import Loading from '../ui/Loading.svelte';
	import Avatar from '../ui/Avatar.svelte';
	import Field from '../ui/Field.svelte';
	import ResultEntry from './ResultEntry.svelte';
	import ReportView from './ReportView.svelte';

	let { id, portal, back }: { id: string; portal: 'lab' | 'clinic' | 'patient' | 'hospital'; back: string } = $props();
	const client = useConvexClient();
	const viewer = useViewer();
	const q = useQuery(api.orders.get, () => ({ token: tok(), id: id as Id<'orders'> }));
	const d = $derived(q.data);
	const o = $derived(d?.order);
	const report = useQuery(api.reports.forOrder, () => (d?.report ? { token: tok(), orderId: id as Id<'orders'> } : 'skip'));
	const pub = useQuery(api.billing.publicInvoice, () => (d?.invoice ? { payToken: d.invoice.payToken } : 'skip'));

	const role = $derived(viewer().role as Role);
	const isLab = $derived(portal === 'lab');
	const can = (roles: Role[]) => roles.includes(role);
	const FRONT: Role[] = ['super_admin', 'lab_admin', 'receptionist', 'accountant'];
	const BENCH: Role[] = ['super_admin', 'lab_admin', 'lab_scientist', 'pathologist', 'radiologist'];
	const balance = $derived(d?.invoice ? Math.max(0, d.invoice.total - d.invoice.amountPaid) : 0);
	const payUrl = $derived(d?.invoice ? `${location.origin}/pay/${d.invoice.payToken}` : '');
	const stepIndex = $derived(o ? ORDER_FLOW.indexOf(o.status as (typeof ORDER_FLOW)[number]) : -1);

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
	const oid = () => id as Id<'orders'>;

	// Modals
	let payOpen = $state(false);
	let pay = $state({ amount: 0, method: 'Cash', reference: '' });
	let sampleOpen = $state(false);
	let sample = $state({ sampleId: '', override: false });
	let rejectOpen = $state(false);
	let cancelOpen = $state(false);
	let reason = $state('');
	let certifyOpen = $state(false);
	let certify = $state({ summary: '', declare: false });
	let deliverOpen = $state(false);
	let channels = $state<string[]>(['portal', 'email', 'whatsapp']);
	let returnOpen = $state(false);
	let priceOpen = $state(false);
	let price = $state<{ items: Record<string, { type: 'percent' | 'amount'; value: number }>; order: { type: 'percent' | 'amount'; value: number } }>({ items: {}, order: { type: 'percent', value: 0 } });

	function openPricing() {
		if (!o) return;
		price.items = Object.fromEntries(o.items.map((i) => [i.testId, { type: i.discountType ?? 'percent', value: i.discountSource === 'GBridge adjustment' ? i.discountValue ?? 0 : 0 }]));
		price.order = { type: o.orderDiscountType ?? 'percent', value: 0 };
		priceOpen = true;
	}

	function downloadInvoice() {
		if (pub.data) invoicePdf(pub.data, pub.data.billTo === 'patient' ? payUrl : undefined);
	}

	const shareText = $derived(
		o && d?.invoice
			? `Hello ${d.patient?.firstName}, your GBridge invoice ${d.invoice.invoiceNo} for ${o.items.map((i) => i.name).join(', ')} is ${naira(balance)}. Pay securely: ${payUrl}`
			: ''
	);
	const tone: Record<string, string> = { sent: 'emerald', simulated: 'sky', queued: 'amber', failed: 'rose' };
</script>

<svelte:head><title>{o ? `${o.orderNo} · GBridge` : 'Test request · GBridge'}</title></svelte:head>

{#if q.isLoading || !d || !o}
	<Loading />
{:else}
	<PageHeader title={o.orderNo} back={back} eyebrow={SOURCES[o.source as keyof typeof SOURCES]}>
		{#snippet actions()}
			<StatusBadge status={o.status} />
			<StatusBadge status={o.paymentStatus} kind="payment" />
			{#if o.priority !== 'routine'}<Badge tone={o.priority === 'stat' ? 'rose' : 'amber'}>{PRIORITIES[o.priority as keyof typeof PRIORITIES]}</Badge>{/if}
		{/snippet}
	</PageHeader>

	<!-- Action bar -->
	{#if !['cancelled', 'rejected'].includes(o.status)}
		<div class="mb-6 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-gradient-to-r from-white to-brand-50/50 p-3">
			<span class="px-2 text-xs font-semibold text-slate-500">Next step:</span>
			{#if isLab}
				{#if o.status === 'requested' && can(FRONT)}
					<button class="btn btn-primary" disabled={busy} onclick={() => run(() => client.mutation(api.orders.confirm, { token: tok(), id: oid() }), o.paymentStatus === 'billed_to_clinic' || d?.clinic?.billingMode === 'clinic_postpaid' ? 'Confirmed — billed to the clinic account' : 'Confirmed — invoice & payment link sent to the patient')}><Check size={16} /> Confirm & issue invoice</button>
					<button class="btn btn-outline" onclick={openPricing}><BadgePercent size={16} /> Adjust discount</button>
					<button class="btn btn-ghost text-rose-600" onclick={() => ((reason = ''), (rejectOpen = true))}><Ban size={16} /> Reject</button>
				{/if}
				{#if o.status === 'confirmed'}
					{#if balance > 0 && can(FRONT)}<button class="btn btn-success" onclick={() => ((pay = { amount: balance, method: 'Cash', reference: '' }), (payOpen = true))}><Wallet size={16} /> Record payment</button>{/if}
					<button class="btn btn-primary" onclick={() => ((sample = { sampleId: '', override: false }), (sampleOpen = true))}><Syringe size={16} /> Collect sample</button>
					{#if can(FRONT) && o.paymentStatus !== 'paid'}<button class="btn btn-outline" onclick={openPricing}><BadgePercent size={16} /> Adjust discount</button>{/if}
					<button class="btn btn-ghost" disabled={busy} onclick={() => run(() => client.mutation(api.orders.resendInvoice, { token: tok(), id: oid() }), 'Invoice re-sent')}><RefreshCcw size={16} /> Resend invoice</button>
					<button class="btn btn-ghost text-rose-600" onclick={() => ((reason = ''), (cancelOpen = true))}><Ban size={16} /> Cancel</button>
				{/if}
				{#if o.status === 'sample_collected' && can(BENCH)}
					<button class="btn btn-primary" disabled={busy} onclick={() => run(() => client.mutation(api.orders.startProcessing, { token: tok(), id: oid() }), 'Processing started')}><FlaskConical size={16} /> Start processing</button>
				{/if}
				{#if o.status === 'processing' && can(BENCH)}
					<button class="btn btn-primary" disabled={busy} onclick={() => run(() => client.mutation(api.orders.submitForCertification, { token: tok(), id: oid() }), 'Submitted for certification')}><Send size={16} /> Submit for certification</button>
				{/if}
				{#if o.status === 'awaiting_certification' && can(CERTIFIER_ROLES)}
					<button class="btn btn-primary" onclick={() => ((certify = { summary: '', declare: false }), (certifyOpen = true))}><ShieldCheck size={16} /> Certify report</button>
					<button class="btn btn-outline" onclick={() => ((reason = ''), (returnOpen = true))}><Undo2 size={16} /> Return for correction</button>
				{/if}
				{#if ['certified', 'delivered'].includes(o.status)}
					<button class="btn btn-primary" onclick={() => (deliverOpen = true)}><Send size={16} /> {o.status === 'delivered' ? 'Re-send results' : 'Deliver results'}</button>
				{/if}
				{#if balance > 0 && o.status !== 'requested' && o.status !== 'confirmed' && can(FRONT)}
					<button class="btn btn-success" onclick={() => ((pay = { amount: balance, method: 'Cash', reference: '' }), (payOpen = true))}><Wallet size={16} /> Record payment</button>
				{/if}
			{:else if portal === 'clinic'}
				{#if o.status === 'requested'}
					<span class="text-sm text-slate-600">Awaiting GBridge confirmation.</span>
					<button class="btn btn-ghost text-rose-600" onclick={() => ((reason = ''), (cancelOpen = true))}><Ban size={16} /> Cancel request</button>
				{:else if ['certified', 'delivered'].includes(o.status)}
					<span class="text-sm font-semibold text-emerald-700">Results are certified and available below.</span>
				{:else}
					<span class="text-sm text-slate-600">{statusLabel(o.status)} at GBridge — you'll be notified when results are certified.</span>
				{/if}
			{:else}
				{#if balance > 0 && d.invoice?.billTo === 'patient'}
					<a class="btn btn-primary" href="/pay/{d.invoice.payToken}?from=app"><CreditCard size={16} /> Pay {naira(balance)} now</a>
				{:else if ['certified', 'delivered'].includes(o.status)}
					<span class="text-sm font-semibold text-emerald-700">Your certified results are ready below.</span>
				{:else}
					<span class="text-sm text-slate-600">{statusLabel(o.status)} — we'll notify you by WhatsApp and email.</span>
				{/if}
			{/if}
		</div>
	{:else}
		<div class="mb-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
			This request was {o.status}. {o.rejectionReason ?? ''}
		</div>
	{/if}

	<!-- Stepper -->
	<div class="card mb-6 overflow-x-auto p-5">
		<ol class="flex min-w-[720px] items-center">
			{#each ORDER_FLOW as s, i (s)}
				{const done = $derived(i <= stepIndex)}
				<li class="flex flex-1 items-center gap-2 last:flex-none">
					<span class="grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold {done ? 'gradient-brand text-white shadow-glow' : 'bg-slate-100 text-slate-400'}">{#if done}<Check size={14} />{:else}{i + 1}{/if}</span>
					<span class="text-[11px] font-semibold whitespace-nowrap {done ? 'text-slate-800' : 'text-slate-400'}">{statusLabel(s)}</span>
					{#if i < ORDER_FLOW.length - 1}<span class="mx-2 h-0.5 flex-1 rounded {i < stepIndex ? 'bg-brand-400' : 'bg-slate-200'}"></span>{/if}
				</li>
			{/each}
		</ol>
	</div>

	<div class="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
		<div class="space-y-6">
			<!-- Patient & referral -->
			<div class="grid gap-6 md:grid-cols-2">
				<section class="card card-pad">
					<h3 class="section-title mb-4">Patient</h3>
					{#if d.patient}
						<div class="flex items-center gap-3">
							<Avatar name={o.patientName} size="lg" />
							<div>
								<p class="font-bold text-slate-900 uppercase">{o.patientName}</p>
								<p class="text-xs text-slate-500">{d.patient.patientNo} · {d.patient.gender} · {age(d.patient.dob)}</p>
							</div>
						</div>
						<dl class="mt-4 grid grid-cols-2 gap-3 text-sm">
							<div><dt class="text-[11px] text-slate-400">Phone</dt><dd class="font-medium">{d.patient.phone}</dd></div>
							<div><dt class="text-[11px] text-slate-400">WhatsApp</dt><dd class="font-medium">{d.patient.whatsapp ?? '—'}</dd></div>
							<div class="col-span-2"><dt class="text-[11px] text-slate-400">Email</dt><dd class="font-medium">{d.patient.email ?? '—'}</dd></div>
							<div><dt class="text-[11px] text-slate-400">Blood group</dt><dd class="font-medium">{d.patient.bloodGroup ?? '—'}</dd></div>
							<div><dt class="text-[11px] text-slate-400">Genotype</dt><dd class="font-medium">{d.patient.genotype ?? '—'}</dd></div>
						</dl>
						{#if isLab}<a class="mt-4 inline-block text-xs font-semibold text-brand-600" href="/lab/patients/{d.patient._id}">Open patient record →</a>{/if}
					{/if}
				</section>
				<section class="card card-pad">
					<h3 class="section-title mb-4">Referral & requesting clinician</h3>
					<dl class="space-y-3 text-sm">
						<div><dt class="text-[11px] text-slate-400">Referred from</dt><dd class="font-semibold">{d.clinic?.name ?? o.referringFacility ?? 'Walk-in / self-referred'} {#if d.clinic}<span class="font-mono text-xs text-slate-400">{d.clinic.code}</span>{/if}</dd></div>
						{#if o.practitioner}
							<div class="rounded-xl bg-slate-50 p-3">
								<p class="font-semibold text-slate-800">{o.practitioner.fullName}</p>
								<p class="text-xs text-slate-500">{o.practitioner.role}{o.practitioner.specialty ? ` · ${o.practitioner.specialty}` : ''}</p>
								<p class="mt-1 text-xs text-slate-600"><span class="font-semibold">{o.practitioner.council ?? 'Licence'}</span> {o.practitioner.licenseNo}{o.practitioner.council ? ` — ${COUNCILS[o.practitioner.council as keyof typeof COUNCILS] ?? ''}` : ''}</p>
								{#if o.practitioner.phone}<p class="text-xs text-slate-500">{o.practitioner.phone}</p>{/if}
							</div>
						{/if}
						<div class="grid grid-cols-2 gap-3">
							<div><dt class="text-[11px] text-slate-400">Provisional diagnosis</dt><dd class="font-medium">{o.provisionalDiagnosis ?? '—'}</dd></div>
							<div><dt class="text-[11px] text-slate-400">Requested</dt><dd class="font-medium">{dateTime(o._creationTime)}</dd></div>
						</div>
						{#if o.clinicalNotes}<div><dt class="text-[11px] text-slate-400">Clinical notes</dt><dd class="text-slate-700">{o.clinicalNotes}</dd></div>{/if}
						{#if o.sampleId}<div><dt class="text-[11px] text-slate-400">Sample</dt><dd class="font-mono text-xs font-semibold">{o.sampleId} · {dateTime(o.sampleCollectedAt)} · {o.sampleCollectedBy}</dd></div>{/if}
					</dl>
				</section>
			</div>

			<!-- Tests & pricing -->
			<section class="card overflow-hidden">
				<div class="flex items-center justify-between p-5 pb-3"><h3 class="section-title">Tests & partner pricing</h3><span class="text-xs text-slate-400">{o.items.length} item(s)</span></div>
				<div class="overflow-x-auto">
					<table class="table">
						<thead><tr><th>Test</th><th>Category</th><th class="text-right">Price</th><th class="text-right">Discount</th><th class="text-right">Amount</th></tr></thead>
						<tbody>
							{#each o.items as i (i.testId)}
								<tr>
									<td><p class="font-semibold text-slate-800">{i.name}</p><p class="text-[11px] text-slate-400">{i.code}</p></td>
									<td><span class="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 uppercase">{i.category}</span></td>
									<td class="text-right">{naira(i.price)}</td>
									<td class="text-right">
										{#if i.discountAmount}<span class="font-semibold text-emerald-600">−{naira(i.discountAmount)}</span><span class="block text-[10px] text-slate-400">{i.discountSource}{i.discountType === 'percent' ? ` (${i.discountValue}%)` : ''}</span>{:else}<span class="text-slate-300">—</span>{/if}
									</td>
									<td class="text-right font-bold">{naira(i.net)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<div class="ml-auto max-w-sm space-y-1.5 p-5 text-sm">
					<div class="flex justify-between"><span class="text-slate-500">Subtotal</span><span>{naira(o.subtotal)}</span></div>
					<div class="flex justify-between text-emerald-600"><span>Test discounts</span><span>−{naira(o.itemDiscountTotal)}</span></div>
					{#if o.orderDiscountAmount}<div class="flex justify-between text-emerald-600"><span>Combined-tests discount</span><span>−{naira(o.orderDiscountAmount)}</span></div>{/if}
					<div class="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold"><span>Total payable</span><span>{naira(o.total)}</span></div>
				</div>
			</section>

			<!-- Results -->
			{#if isLab && ['sample_collected', 'processing', 'awaiting_certification', 'certified', 'delivered'].includes(o.status)}
				<section class="card card-pad">
					<div class="mb-4 flex items-center justify-between">
						<h3 class="section-title">Result entry</h3>
						<span class="text-xs text-slate-500">{d.results.length}/{o.items.length} tests resulted</span>
					</div>
					<div class="space-y-4">
						{#each d.tests as t (t._id)}
							<ResultEntry orderId={id} test={t} existing={d.results.find((r) => r.testId === t._id)} readonly={['certified', 'delivered'].includes(o.status) || !can(BENCH)} />
						{/each}
					</div>
				</section>
			{/if}
			{#if report.data}
				<ReportView data={report.data as any} />
			{/if}
		</div>

		<!-- Right rail -->
		<aside class="space-y-6">
			<section class="card overflow-hidden">
				<div class="gradient-card p-5 text-white">
					<div class="flex items-center justify-between"><p class="text-xs font-semibold text-white/75">Invoice {d.invoice?.invoiceNo ?? '(issued on confirmation)'}</p><Receipt size={18} class="text-white/70" /></div>
					<p class="mt-2 text-3xl font-extrabold">{naira(d.invoice ? balance : o.total)}</p>
					<p class="text-xs text-white/70">{d.invoice ? (balance > 0 ? 'Balance due' : 'Fully settled') : 'Estimated total'}{d.invoice?.billTo === 'clinic' ? ' · billed to clinic' : ''}</p>
					<div class="mt-4 grid grid-cols-2 gap-3 border-t border-white/20 pt-3 text-xs">
						<div><p class="text-white/70">Total</p><p class="font-bold">{naira(o.total)}</p></div>
						<div><p class="text-white/70">Paid</p><p class="font-bold">{naira(o.amountPaid)}</p></div>
					</div>
				</div>
				{#if d.invoice}
					<div class="space-y-3 p-5">
						{#if d.invoice.billTo === 'patient' && balance > 0}
							<p class="text-xs font-semibold text-slate-500">Payment link</p>
							<div class="flex gap-2">
								<input class="input py-2 font-mono text-[11px]" readonly value={payUrl} />
								<button class="btn btn-outline px-3" onclick={() => copy(payUrl).then(() => toast.success('Payment link copied'))} aria-label="Copy link"><Copy size={15} /></button>
							</div>
							{#if isLab && d.patient}
								<div class="grid grid-cols-2 gap-2">
									<a class="btn btn-success btn-sm" target="_blank" rel="noopener" href={waLink(d.patient.whatsapp ?? d.patient.phone, shareText)}><MessageCircle size={14} /> WhatsApp</a>
									<a class="btn btn-outline btn-sm" href="mailto:{d.patient.email ?? ''}?subject={encodeURIComponent(`Invoice ${d.invoice.invoiceNo}`)}&body={encodeURIComponent(shareText)}"><Mail size={14} /> Email</a>
								</div>
							{/if}
						{/if}
						<button class="btn btn-outline btn-sm w-full" onclick={downloadInvoice} disabled={!pub.data}><Download size={14} /> Download invoice PDF</button>
						{#if d.payments.length}
							<div class="border-t border-slate-100 pt-3">
								<p class="mb-2 text-xs font-semibold text-slate-500">Payments</p>
								{#each d.payments as p (p._id)}
									<div class="flex items-center justify-between py-1.5 text-sm">
										<span><span class="font-semibold">{naira(p.amount)}</span><span class="block text-[11px] text-slate-400">{p.method} · {date(p._creationTime)}</span></span>
										<span class="font-mono text-[10px] text-slate-400">{p.reference.slice(0, 16)}</span>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				{/if}
			</section>

			<section class="card card-pad">
				<h3 class="section-title mb-4">Activity timeline</h3>
				<ol class="relative space-y-4 border-l-2 border-slate-100 pl-5">
					{#each [...o.timeline].reverse() as t, i (i)}
						<li class="relative">
							<span class="absolute top-1 -left-[27px] size-3 rounded-full ring-4 ring-white {i === 0 ? 'bg-brand-500' : 'bg-slate-300'}"></span>
							<p class="text-sm font-semibold text-slate-800">{statusLabel(t.status).replace(/^./, (c) => c.toUpperCase())}</p>
							<p class="text-[11px] text-slate-500">{dateTime(t.at)} · {t.by}</p>
							{#if t.note}<p class="mt-0.5 text-xs text-slate-600">{t.note}</p>{/if}
						</li>
					{/each}
				</ol>
			</section>

			{#if isLab && d.messages.length}
				<section class="card card-pad">
					<h3 class="section-title mb-3">Messages sent</h3>
					<div class="space-y-2">
						{#each d.messages.slice(0, 10) as m (m._id)}
							<div class="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2">
								{#if m.channel === 'whatsapp'}<MessageCircle size={15} class="text-emerald-500" />{:else}<Mail size={15} class="text-brand-500" />{/if}
								<div class="min-w-0 flex-1"><p class="truncate text-xs font-semibold">{m.subject ?? m.kind}</p><p class="truncate text-[11px] text-slate-500">{m.to}</p></div>
								<Badge tone={tone[m.status]}>{m.status}</Badge>
							</div>
						{/each}
					</div>
				</section>
			{/if}
		</aside>
	</div>

	<!-- Modals -->
	<Modal bind:open={payOpen} title="Record payment" subtitle="Front-desk payment. Patient, clinic and lab are notified by email." size="sm">
		<div class="space-y-4">
			<Field label="Amount (₦)" required><input class="input" type="number" min="1" step="any" max={balance} bind:value={pay.amount} /></Field>
			<Field label="Method" required><select class="input" bind:value={pay.method}>{#each PAYMENT_METHODS as m (m)}<option>{m}</option>{/each}</select></Field>
			<Field label="Reference / receipt no." hint="Leave blank to auto-generate"><input class="input" bind:value={pay.reference} /></Field>
		</div>
		{#snippet footer()}
			<button class="btn btn-outline" onclick={() => (payOpen = false)}>Cancel</button>
			<button class="btn btn-success" disabled={busy} onclick={async () => (await run(() => client.mutation(api.orders.recordPayment, { token: tok(), id: oid(), amount: Number(pay.amount), method: pay.method, reference: pay.reference || undefined }), 'Payment recorded')) && (payOpen = false)}>Record {naira(Number(pay.amount))}</button>
		{/snippet}
	</Modal>

	<Modal bind:open={sampleOpen} title="Collect sample" subtitle="Label the specimen with the sample ID." size="sm">
		<div class="space-y-4">
			<Field label="Sample / accession ID" hint="Leave blank to auto-generate"><input class="input font-mono" bind:value={sample.sampleId} /></Field>
			{#if o.paymentStatus === 'unpaid' || o.paymentStatus === 'partial'}
				<label class="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800"><input type="checkbox" class="mt-0.5 accent-amber-600" bind:checked={sample.override} /> Proceed without full payment (lab manager approval; STAT requests are exempt)</label>
			{/if}
		</div>
		{#snippet footer()}
			<button class="btn btn-outline" onclick={() => (sampleOpen = false)}>Cancel</button>
			<button class="btn btn-primary" disabled={busy} onclick={async () => (await run(() => client.mutation(api.orders.collectSample, { token: tok(), id: oid(), sampleId: sample.sampleId || undefined, override: sample.override }), 'Sample collected')) && (sampleOpen = false)}>Confirm collection</button>
		{/snippet}
	</Modal>

	<Modal bind:open={rejectOpen} title="Reject request" size="sm">
		<Field label="Reason (shared with the referring clinic)" required><textarea class="input" bind:value={reason} placeholder="e.g. Haemolysed sample, incomplete referral details…"></textarea></Field>
		{#snippet footer()}
			<button class="btn btn-outline" onclick={() => (rejectOpen = false)}>Back</button>
			<button class="btn btn-danger" disabled={busy || !reason.trim()} onclick={async () => (await run(() => client.mutation(api.orders.reject, { token: tok(), id: oid(), reason }), 'Request rejected')) && (rejectOpen = false)}>Reject request</button>
		{/snippet}
	</Modal>

	<Modal bind:open={cancelOpen} title="Cancel request" size="sm">
		<Field label="Reason (optional)"><textarea class="input" bind:value={reason}></textarea></Field>
		{#snippet footer()}
			<button class="btn btn-outline" onclick={() => (cancelOpen = false)}>Back</button>
			<button class="btn btn-danger" disabled={busy} onclick={async () => (await run(() => client.mutation(api.orders.cancel, { token: tok(), id: oid(), reason: reason || undefined }), 'Request cancelled')) && (cancelOpen = false)}>Cancel request</button>
		{/snippet}
	</Modal>

	<Modal bind:open={returnOpen} title="Return for correction" size="sm">
		<Field label="What needs correcting?" required><textarea class="input" bind:value={reason}></textarea></Field>
		{#snippet footer()}
			<button class="btn btn-outline" onclick={() => (returnOpen = false)}>Back</button>
			<button class="btn btn-warm" disabled={busy || !reason.trim()} onclick={async () => (await run(() => client.mutation(api.orders.returnForCorrection, { token: tok(), id: oid(), note: reason }), 'Returned to bench')) && (returnOpen = false)}>Return</button>
		{/snippet}
	</Modal>

	<Modal bind:open={certifyOpen} title="Certify report" subtitle="Your name, title and licence number are embedded in the report." size="md">
		<div class="space-y-4">
			<div class="flex items-center gap-3 rounded-2xl bg-slate-50 p-4">
				<Avatar name={viewer().name} />
				<div><p class="font-bold">{viewer().name}</p><p class="text-xs text-slate-500">{viewer().title ?? role} · {viewer().council ?? ''} {viewer().licenseNo ?? 'No licence on profile'}</p></div>
			</div>
			<Field label="Interpretation / summary (optional)"><textarea class="input" rows="4" bind:value={certify.summary} placeholder="Overall interpretation and recommendations…"></textarea></Field>
			<label class="flex items-start gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3 text-sm text-navy-900">
				<input type="checkbox" class="mt-0.5 accent-brand-600" bind:checked={certify.declare} />
				<span>I confirm I have reviewed these results, that quality control was within limits, and I certify this report as a licensed professional.</span>
			</label>
		</div>
		{#snippet footer()}
			<button class="btn btn-outline" onclick={() => (certifyOpen = false)}>Cancel</button>
			<button class="btn btn-primary" disabled={busy || !certify.declare} onclick={async () => (await run(() => client.mutation(api.orders.certify, { token: tok(), id: oid(), summary: certify.summary || undefined, confirmDeclaration: certify.declare }), 'Report certified & delivered')) && (certifyOpen = false)}><ShieldCheck size={16} /> Certify & sign</button>
		{/snippet}
	</Modal>

	<Modal bind:open={deliverOpen} title="Deliver results" subtitle="Send the certified report link to the patient and referring clinic." size="sm">
		<div class="space-y-2">
			{#each [['portal', 'Clinic & patient dashboards'], ['email', `Email — ${d.patient?.email ?? 'no patient email'}${d.clinic ? ` & ${d.clinic.email}` : ''}`], ['whatsapp', `WhatsApp — ${d.patient?.whatsapp ?? d.patient?.phone}`]] as [k, label] (k)}
				<label class="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm"><input type="checkbox" class="accent-brand-500" value={k} bind:group={channels} /> {label}</label>
			{/each}
			{#if !d.patient?.consentToMessaging}<p class="text-xs text-amber-700">Patient has not consented to WhatsApp messaging — WhatsApp will be skipped.</p>{/if}
		</div>
		{#snippet footer()}
			<button class="btn btn-outline" onclick={() => (deliverOpen = false)}>Cancel</button>
			<button class="btn btn-primary" disabled={busy || !channels.length} onclick={async () => (await run(() => client.mutation(api.orders.deliver, { token: tok(), id: oid(), channels }), 'Results delivered')) && (deliverOpen = false)}><Send size={16} /> Send now</button>
		{/snippet}
	</Modal>

	<Modal bind:open={priceOpen} title="Adjust GBridge discount" subtitle="Overrides the partner rule for this request only. The invoice updates automatically." size="md">
		<div class="space-y-3">
			{#each o.items as i (i.testId)}
				<div class="grid grid-cols-[1fr_110px_110px] items-center gap-2">
					<div><p class="text-sm font-semibold">{i.name}</p><p class="text-[11px] text-slate-400">{naira(i.price)}{i.discountAmount ? ` · current −${naira(i.discountAmount)}` : ''}</p></div>
					<select class="input py-2 text-xs" bind:value={price.items[i.testId].type}><option value="percent">% off</option><option value="amount">₦ off</option></select>
					<input class="input py-2 text-xs" type="number" min="0" step="any" bind:value={price.items[i.testId].value} placeholder="0 = rule" />
				</div>
			{/each}
			<div class="grid grid-cols-[1fr_110px_110px] items-center gap-2 border-t border-slate-100 pt-3">
				<p class="text-sm font-semibold">Combined tests (whole order)</p>
				<select class="input py-2 text-xs" bind:value={price.order.type}><option value="percent">% off</option><option value="amount">₦ off</option></select>
				<input class="input py-2 text-xs" type="number" min="0" step="any" bind:value={price.order.value} />
			</div>
			<p class="text-xs text-slate-500">Leave a value at 0 to keep the clinic's standing partner rule.</p>
		</div>
		{#snippet footer()}
			<button class="btn btn-outline" onclick={() => (priceOpen = false)}>Cancel</button>
			<button
				class="btn btn-primary"
				disabled={busy}
				onclick={async () =>
					(await run(
						() =>
							client.mutation(api.orders.reprice, {
								token: tok(),
								id: oid(),
								testIds: o.items.map((i) => i.testId),
								itemOverrides: Object.entries(price.items).filter(([, v]) => v.value > 0).map(([testId, v]) => ({ testId: testId as Id<'tests'>, type: v.type, value: Number(v.value) })),
								orderOverride: price.order.value > 0 ? { type: price.order.type, value: Number(price.order.value) } : undefined
							}),
						'Pricing updated'
					)) && (priceOpen = false)}><Pencil size={16} /> Apply</button>
		{/snippet}
	</Modal>
{/if}
