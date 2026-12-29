<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { CheckCircle, CreditCard, Download, Landmark, Lock, ShieldCheck, TriangleAlert } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { date, naira } from '#lib/utils/format.ts';
	import { invoicePdf } from '#lib/utils/pdf.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { session } from '#lib/stores/session.svelte.ts';
	import Logo from '#lib/components/layout/Logo.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';

	const client = useConvexClient();
	const token = $derived(page.params.token ?? '');
	const fromApp = $derived(page.url.searchParams.get('from') === 'app');
	const q = useQuery(api.billing.publicInvoice, () => ({ payToken: token }));
	const inv = $derived(q.data);
	const balance = $derived(inv ? Math.max(0, inv.total - inv.amountPaid) : 0);
	let busy = $state(false);
	let verifying = $state(false);

	// Returning from the Paystack checkout: confirm the reference.
	$effect(() => {
		const reference = page.url.searchParams.get('reference') ?? page.url.searchParams.get('trxref');
		if (!reference || verifying) return;
		verifying = true;
		client
			.action(api.billing.verifyPaystack, { payToken: token, reference })
			.then((s) => (s === 'pending' ? toast.info('Payment pending', 'We will update this invoice once Paystack confirms.') : toast.success('Payment confirmed')))
			.catch((e) => toast.error(e, 'Verification failed'));
	});

	async function pay() {
		if (!inv) return;
		busy = true;
		const channel = fromApp ? 'in_app' : 'payment_link';
		try {
			if (inv.gateway === 'test') {
				await client.mutation(api.billing.payTestMode, { payToken: token, channel });
				toast.success('Payment successful', 'Receipts have been sent to every party by email.');
			} else {
				const res = await client.action(api.billing.startPaystack, { payToken: token, channel, returnUrl: `${location.origin}/pay/${token}${fromApp ? '?from=app' : ''}` });
				location.href = res.url;
			}
		} catch (err) {
			toast.error(err, 'Payment failed');
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Invoice {inv?.invoiceNo ?? ''} · GBridge Diagnostics</title></svelte:head>

<div class="gradient-hero min-h-screen px-4 py-10">
	<div class="mx-auto max-w-3xl">
		<div class="mb-6 flex items-center justify-between">
			<a href="/"><Logo dark /></a>
			{#if fromApp && session.token}<button class="btn btn-sm bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20" onclick={() => history.back()}>Back to dashboard</button>{/if}
		</div>
		{#if q.isLoading}
			<div class="card"><Loading label="Loading invoice…" /></div>
		{:else if !inv}
			<div class="card card-pad text-center">
				<TriangleAlert size={48} class="mx-auto text-amber-500" />
				<h1 class="mt-3 text-xl font-extrabold">Invoice link not valid</h1>
				<p class="mt-1 text-slate-500">This payment link is incorrect or has expired. Please contact GBridge Diagnostics.</p>
			</div>
		{:else}
			<div class="card overflow-hidden">
				<div class="flex flex-col justify-between gap-4 border-b border-slate-100 p-6 sm:flex-row sm:items-start">
					<div>
						<p class="text-xs font-bold tracking-widest text-slate-400 uppercase">Invoice</p>
						<h1 class="mono mt-1 text-2xl font-extrabold">{inv.invoiceNo}</h1>
						<p class="mt-1 text-sm text-slate-500">Issued {date(inv.issuedAt)} · Due {date(inv.dueDate)} · Request {inv.orderNo}</p>
					</div>
					<div class="text-left sm:text-right">
						<p class="text-xs text-slate-500">Balance due</p>
						<p class="text-3xl font-extrabold {balance ? 'text-slate-900' : 'text-emerald-600'}">{naira(balance)}</p>
						<span class="mt-1 inline-block rounded-full px-3 py-1 text-xs font-bold {inv.status === 'paid' ? 'bg-emerald-50 text-emerald-700' : inv.status === 'partial' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}">{inv.status.toUpperCase()}</span>
					</div>
				</div>
				<div class="grid gap-4 p-6 text-sm sm:grid-cols-2">
					<div><p class="text-xs text-slate-400">Patient</p><p class="font-semibold">{inv.patientName}</p><p class="mono text-xs text-slate-500">{inv.patientNo}</p></div>
					<div><p class="text-xs text-slate-400">Bill to</p><p class="font-semibold">{inv.billTo === 'clinic' ? inv.clinicName : inv.patientName}</p>{#if inv.clinicName}<p class="text-xs text-slate-500">Referred by {inv.clinicName}</p>{/if}</div>
				</div>
				<div class="overflow-x-auto px-6">
					<table class="table">
						<thead><tr><th>Test</th><th class="text-right">Price</th><th class="text-right">Discount</th><th class="text-right">Amount</th></tr></thead>
						<tbody>
							{#each inv.items as it (it.code)}
								<tr>
									<td><span class="font-semibold">{it.name}</span> <span class="mono text-xs text-slate-400">{it.code}</span></td>
									<td class="text-right">{naira(it.price)}</td>
									<td class="text-right text-emerald-600">{it.discountAmount ? `− ${naira(it.discountAmount)}` : '—'}</td>
									<td class="text-right font-semibold">{naira(it.net)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<div class="ml-auto w-full max-w-xs space-y-1.5 p-6 text-sm">
					<div class="flex justify-between"><span class="text-slate-500">Subtotal</span><span>{naira(inv.subtotal)}</span></div>
					{#if inv.discount}<div class="flex justify-between text-emerald-600"><span>Partner discount</span><span>− {naira(inv.discount)}</span></div>{/if}
					<div class="flex justify-between border-t border-slate-100 pt-2 text-base font-extrabold"><span>Total</span><span>{naira(inv.total)}</span></div>
					{#if inv.amountPaid}<div class="flex justify-between text-slate-500"><span>Paid</span><span>{naira(inv.amountPaid)}</span></div>{/if}
				</div>
				<div class="border-t border-slate-100 bg-slate-50 p-6">
					{#if balance > 0 && inv.billTo !== 'clinic' && inv.gateway === 'none'}
						<p class="flex items-center gap-2 text-sm text-slate-600"><CreditCard size={18} /> Online payment is not available yet. Please pay by bank transfer or at the front desk.</p>
					{:else if balance > 0 && inv.billTo !== 'clinic'}
						<button class="btn btn-primary w-full py-4 text-base" disabled={busy} onclick={pay}>
							<Lock size={18} /> {busy ? 'Processing…' : `Pay ${naira(balance)} securely`}
						</button>
						<p class="mt-2 flex items-center justify-center gap-1.5 text-xs text-slate-500">
							<ShieldCheck size={14} />
							{inv.gateway === 'test' ? 'Sandbox mode — no real card is charged.' : 'Card, bank transfer & USSD via Paystack.'}
						</p>
					{:else if balance > 0}
						<p class="flex items-center gap-2 text-sm text-slate-600"><CreditCard size={18} /> This invoice is billed to {inv.clinicName} on account. No payment is required from the patient.</p>
					{:else}
						<p class="flex items-center gap-2 font-semibold text-emerald-700"><CheckCircle size={20} /> Paid in full — thank you! Your tests are being processed.</p>
					{/if}
					{#if inv.bank.accountNumber && balance > 0}
						<div class="mt-4 flex gap-3 rounded-xl bg-white p-4 text-sm ring-1 ring-slate-200">
							<Landmark size={18} class="mt-0.5 text-slate-400" />
							<p>Or transfer to <b>{inv.bank.bankName}</b> · {inv.bank.accountName} · <span class="mono font-bold">{inv.bank.accountNumber}</span>, using <span class="mono">{inv.invoiceNo}</span> as narration.</p>
						</div>
					{/if}
					<div class="mt-4 flex flex-wrap justify-center gap-2">
						<button class="btn btn-outline btn-sm" onclick={() => invoicePdf(inv, location.href)}><Download size={16} /> Download invoice PDF</button>
						{#if !fromApp}<button class="btn btn-ghost btn-sm" onclick={() => goto('/login')}>Sign in to your dashboard</button>{/if}
					</div>
				</div>
			</div>
			<p class="mt-6 text-center text-xs text-white/50">{inv.lab.name} · {inv.lab.address} · {inv.lab.phone}</p>
		{/if}
	</div>
</div>
