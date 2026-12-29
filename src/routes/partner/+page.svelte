<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import { BadgePercent, CheckCircle, LayoutDashboard, Send, Stethoscope } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { blankClinic, clinicCore } from '#lib/forms.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import PublicShell from '#lib/components/landing/PublicShell.svelte';
	import ClinicForm from '#lib/components/domain/ClinicForm.svelte';
	import SEO from '#lib/components/SEO.svelte';
	import Faq from '#lib/components/landing/Faq.svelte';
	import { PARTNER_FAQ } from '#lib/seo/faq.ts';
	import { BUILD_DATE } from '#lib/seo/site.ts';
	import { faqPage, graph, organization, webPage, website } from '#lib/seo/schema.ts';
	import { page } from '$app/state';

	const origin = $derived(page.url.origin);
	const description = 'Clinics and hospitals can apply to refer patients to GBridge: a partner dashboard, negotiated discounts and certified results delivered back by dashboard, WhatsApp and email.';
	const jsonLd = $derived(
		graph(
			organization(origin),
			website(origin),
			webPage(origin, { path: '/partner', name: 'Become a GBridge partner clinic', description, modified: BUILD_DATE, trail: [{ name: 'Home', path: '/' }, { name: 'Partner clinics', path: '/partner' }] }),
			faqPage(origin, '/partner', PARTNER_FAQ)
		)
	);

	const client = useConvexClient();
	let form = $state(blankClinic());
	let busy = $state(false);
	let done = $state<string | null>(null);

	async function submit() {
		busy = true;
		try {
			const res = await client.mutation(api.clinics.apply, { ...clinicCore(form), message: form.message || undefined });
			done = typeof res === 'object' && res && 'code' in res ? String(res.code) : 'received';
			window.scrollTo({ top: 0, behavior: 'smooth' });
		} catch (err) {
			toast.error(err, 'Could not submit application');
		} finally {
			busy = false;
		}
	}
</script>

<SEO title="Become a partner clinic" {description} path="/partner" {jsonLd} />

<PublicShell>
	<section class="gradient-hero px-6 pt-32 pb-24 text-white">
		<div class="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[1.2fr_1fr] lg:items-end">
			<div>
				<p class="text-sm font-semibold tracking-widest text-sky-300 uppercase">Partnership programme</p>
				<h1 class="mt-2 text-4xl font-extrabold md:text-5xl">How can a clinic partner with GBridge? Refer patients, get certified results back fast.</h1>
				<p class="mt-3 max-w-xl text-white/70">Registered clinics and hospitals get a dedicated dashboard, negotiated discounts and automatic result delivery to the clinic and the patient.</p>
			</div>
			<div class="grid grid-cols-3 gap-3 text-center text-sm">
				{#each [[BadgePercent, 'Partner discounts'], [LayoutDashboard, 'Referral dashboard'], [Stethoscope, 'Doctor-linked requests']] as const as [Icon, label] (label)}
					<div class="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15"><Icon class="mx-auto text-coral-400" /><p class="mt-2 font-semibold">{label}</p></div>
				{/each}
			</div>
		</div>
	</section>
	<section class="mx-auto -mt-12 max-w-4xl px-6 pb-20">
		{#if done}
			<div class="card card-pad text-center">
				<CheckCircle size={56} class="mx-auto text-emerald-500" />
				<h2 class="mt-4 text-2xl font-extrabold">Application received</h2>
				<p class="mx-auto mt-2 max-w-md text-slate-500">
					Thank you. Our partnerships team will verify your council registration and contact you within 2 working days.
					{#if done !== 'received'}Your reference is <span class="mono font-bold text-slate-800">{done}</span>.{/if}
				</p>
				<a href="/" class="btn btn-outline mt-6">Back to home</a>
			</div>
		{:else}
			<div class="card card-pad">
				<h2 class="flex items-center gap-2 text-xl font-extrabold"><Send size={20} class="text-brand-500" /> Partnership application</h2>
				<p class="mt-1 mb-6 text-sm text-slate-500">Provide your facility's formal registration details. Fields marked * are required for verification.</p>
				<ClinicForm bind:value={form} mode="apply" {busy} onsubmit={submit} />
			</div>
		{/if}
	</section>

	<Faq faqs={PARTNER_FAQ} id="partner-faq" heading="Questions about partnering with GBridge" />
</PublicShell>
