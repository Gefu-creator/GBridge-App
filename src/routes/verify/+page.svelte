<script lang="ts">
	import { goto } from '$app/navigation';
	import { BadgeCheck, CreditCard, QrCode } from '@lucide/svelte';
	import { page } from '$app/state';
	import PublicShell from '#lib/components/landing/PublicShell.svelte';
	import SEO from '#lib/components/SEO.svelte';
	import { BUILD_DATE } from '#lib/seo/site.ts';
	import { graph, organization, webPage, website } from '#lib/seo/schema.ts';

	const origin = $derived(page.url.origin);
	const description = 'Check that a GBridge laboratory report is genuine with its verification code or QR, or open an invoice payment link. No account needed.';
	const jsonLd = $derived(
		graph(organization(origin), website(origin), webPage(origin, { path: '/verify', name: 'Verify a GBridge report or pay an invoice', description, modified: BUILD_DATE, trail: [{ name: 'Home', path: '/' }, { name: 'Verify a report', path: '/verify' }] }))
	);

	let code = $state('');
	let link = $state('');
	function verify(e: SubmitEvent) {
		e.preventDefault();
		if (code.trim()) goto(`/r/${encodeURIComponent(code.trim().toUpperCase())}`);
	}
	function pay(e: SubmitEvent) {
		e.preventDefault();
		const v = link.trim();
		const token = v.includes('/pay/') ? v.split('/pay/')[1].split(/[?#]/)[0] : v;
		if (token) goto(`/pay/${encodeURIComponent(token)}`);
	}
</script>

<SEO title="Verify a report or pay an invoice" {description} path="/verify" {jsonLd} />

<PublicShell>
	<section class="gradient-hero px-6 pt-32 pb-24 text-white">
		<div class="mx-auto max-w-4xl text-center">
			<h1 class="text-4xl font-extrabold md:text-5xl">How do I verify a lab report or pay an invoice?</h1>
			<p class="mx-auto mt-3 max-w-xl text-white/70">Every certified GBridge report carries a unique verification code and QR. Invoices carry a secure payment link.</p>
		</div>
	</section>
	<section class="mx-auto -mt-12 grid max-w-4xl gap-6 px-6 pb-20 md:grid-cols-2">
		<form class="card card-pad" onsubmit={verify}>
			<span class="grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><BadgeCheck /></span>
			<h2 class="mt-4 text-xl font-extrabold">Verify a lab report</h2>
			<p class="mt-1 text-sm text-slate-500">Enter the code printed at the bottom of the report, or scan its QR code.</p>
			<input class="input mono mt-5 py-3 text-center text-lg tracking-[0.3em] uppercase" placeholder="ABCD-1234" bind:value={code} required />
			<button class="btn btn-primary mt-4 w-full"><QrCode size={18} /> Verify report</button>
		</form>
		<form id="pay" class="card card-pad scroll-mt-28" onsubmit={pay}>
			<span class="grid size-12 place-items-center rounded-2xl bg-orange-50 text-orange-500"><CreditCard /></span>
			<h2 class="mt-4 text-xl font-extrabold">Pay an invoice</h2>
			<p class="mt-1 text-sm text-slate-500">Paste the payment link you received by WhatsApp or email.</p>
			<input class="input mt-5 py-3" placeholder="https://…/pay/…" bind:value={link} required />
			<button class="btn btn-warm mt-4 w-full">Open invoice</button>
			<p class="mt-3 text-center text-xs text-slate-400">Registered patients can also pay inside their dashboard.</p>
		</form>
	</section>
</PublicShell>
