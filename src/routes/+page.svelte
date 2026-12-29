<script lang="ts">
	import Glyph from '#lib/components/ui/Glyph.svelte';
	import { useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import {
		ArrowRight,
		BadgeCheck,
		BadgePercent,
		Bell,
		Building,
		CircleCheck,
		ClipboardList,
		Download,
		FileChartColumn,
		FlaskConical,
		Handshake,
		HeartPulse,
		LayoutDashboard,
		Mail,
		MessageCircle,
		Microscope,
		QrCode,
		Receipt,
		ScanLine,
		ShieldCheck,
		Sparkles,
		Stethoscope,
		Syringe,
		UserRound,
		Wallet,
		Zap
	} from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import PublicShell from '#lib/components/landing/PublicShell.svelte';
	import Price from '#lib/components/ui/Price.svelte';
	import SEO from '#lib/components/SEO.svelte';
	import Faq from '#lib/components/landing/Faq.svelte';
	import TLDR from '#lib/components/landing/TLDR.svelte';
	import { HOME_FAQ } from '#lib/seo/faq.ts';
	import { BUILD_DATE, SITE } from '#lib/seo/site.ts';
	import { faqPage, graph, organization, webPage, website } from '#lib/seo/schema.ts';

	let { data } = $props();
	// Server-rendered list first (so crawlers see real prices), then the live subscription takes over.
	const catalog = useQuery(api.catalog.publicList, {}, () => ({ initialData: data.catalog }));
	let code = $state('');

	const origin = $derived(page.url.origin);
	const jsonLd = $derived(
		graph(
			organization(origin),
			website(origin),
			webPage(origin, { path: '/', name: `${SITE.name}: ${SITE.tagline}`, description: SITE.description, modified: BUILD_DATE, trail: [{ name: 'Home', path: '/' }] }),
			faqPage(origin, '/', HOME_FAQ)
		)
	);

	const featured = $derived((catalog.data ?? []).filter((t) => ['FBC', 'MP', 'LIPID', 'TFT', 'HBA1C', 'PELV', 'FHP', 'EXEC'].includes(t.code)));
	const categories = $derived([...new Set((catalog.data ?? []).map((t) => t.category))]);

	const steps = [
		{ icon: ClipboardList, emoji: '📝', title: 'Clinic sends request', body: 'Doctor or nurse picks tests from our shared catalog, selects the patient and signs the request with their licence details.' },
		{ icon: BadgePercent, emoji: '🏷️', title: 'Partner discount & invoice', body: 'GBridge confirms, applies your negotiated discount per test or per bundle, and sends the patient an invoice with a payment link.' },
		{ icon: Syringe, emoji: '🧫', title: 'Sample & analysis', body: 'Once paid, the sample is collected, barcoded and processed with full chain-of-custody on the LIMS bench.' },
		{ icon: ShieldCheck, emoji: '✅', title: 'Certified & delivered', body: 'A licensed scientist or pathologist certifies the report. It lands in the clinic dashboard, patient WhatsApp, email and as a verifiable PDF.' }
	];

	const services = [
		{ icon: HeartPulse, emoji: '🩸', title: 'Haematology', body: 'FBC, genotype, clotting profiles and blood grouping.', tone: 'from-emerald-400 to-teal-500' },
		{ icon: FlaskConical, title: 'Clinical Chemistry', body: 'E/U/Cr, LFT, lipid profile, HbA1c, cardiac markers.', emoji: '⚗️', tone: 'from-sky-500 to-blue-600' },
		{ icon: Microscope, title: 'Microbiology', body: 'Cultures & sensitivity for urine, stool, blood and swabs.', emoji: '🦠', tone: 'from-green-500 to-emerald-600' },
		{ icon: Sparkles, title: 'Hormones & Fertility', body: 'Thyroid, female hormonal profile, semen analysis, β-hCG.', emoji: '🧬', tone: 'from-teal-400 to-sky-500' },
		{ icon: ScanLine, title: 'Imaging & Radiology', body: 'Pelvic, abdominal & obstetric scans, chest X-ray, ECG.', emoji: '🩻', tone: 'from-cyan-500 to-blue-600' },
		{ icon: Zap, title: 'Molecular / PCR', body: 'HBV & HIV viral loads with consultant interpretation.', emoji: '🔬', tone: 'from-lime-400 to-emerald-500' }
	];
</script>

<SEO title="{SITE.name}: {SITE.tagline}" description={SITE.description} path="/" {jsonLd} />

<PublicShell transparent>
	<!-- HERO -->
	<section class="gradient-hero relative overflow-hidden pt-28 pb-24 text-white sm:pt-36">
		<div class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.08)_1px,transparent_0)] [background-size:28px_28px]"></div>
		<div class="relative mx-auto grid max-w-7xl items-center gap-14 px-6 lg:grid-cols-[1.05fr_1fr]">
			<div class="animate-fade-up">
				<span class="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-semibold text-sky-100 backdrop-blur"><Sparkles size={14} class="text-coral-400" /> Referral-first laboratory network</span>
				<h1 class="mt-6 text-4xl leading-[1.05] font-extrabold tracking-tight sm:text-6xl">
					Diagnostics that <span class="text-gradient">bridge</span> clinics, patients & certified results.
				</h1>
				<p class="mt-6 max-w-xl text-lg text-white/70">GBridge Diagnostic Centers receives referrals from partner and non-partner clinics, processes every test on an enterprise LIMS, and delivers licensed-scientist-certified results to the clinic dashboard, the patient’s WhatsApp and email — as a verifiable PDF.</p>
				<div class="mt-6 max-w-xl">
					<TLDR dark>GBridge is a Nigerian diagnostic laboratory with published prices, online appointments and certified results sent by WhatsApp, email and a PDF you can verify.</TLDR>
				</div>
				<div class="mt-8 flex flex-wrap gap-3">
					<a href="/partner" class="btn btn-primary px-6 py-3.5 text-base"><Handshake size={18} /> Become a partner clinic</a>
					<a href="/tests" class="btn border border-white/25 bg-white/5 px-6 py-3.5 text-base text-white hover:bg-white/15">Browse tests & prices <ArrowRight size={18} /></a>
				</div>
				<div class="mt-10 grid max-w-lg grid-cols-3 gap-6">
					{#each [[catalog.data?.length ? `${catalog.data.length}` : '45+', 'Tests & panels'], ['< 6h', 'Routine TAT'], ['100%', 'Certified reports']] as [v, l] (l)}
						<div><p class="text-3xl font-extrabold">{v}</p><p class="text-xs text-white/60">{l}</p></div>
					{/each}
				</div>
			</div>

			<!-- Product mock -->
			<div class="relative hidden lg:block">
				<div class="absolute -top-10 -left-8 size-40 rounded-full bg-sky-400/30 blur-3xl"></div>
				<div class="absolute -right-6 -bottom-10 size-48 rounded-full bg-green-500/30 blur-3xl"></div>
				<div class="relative rounded-[28px] border border-white/15 bg-white/10 p-3 shadow-2xl backdrop-blur-xl">
					<div class="rounded-[22px] bg-white p-5 text-slate-800">
						<div class="flex items-center justify-between">
							<p class="font-extrabold">Lab Management</p>
							<span class="flex items-center gap-2 text-[11px] font-semibold text-slate-500"><Bell size={14} /> MEDIREST HOSPITAL</span>
						</div>
						<div class="mt-4 grid grid-cols-3 gap-3">
							{#each [['Test Completed', '309', 'bg-sky-50'], ['In Progress', '53', 'bg-green-50'], ['Pending', '30', 'bg-orange-50']] as [l, v, bg] (l)}
								<div class="rounded-2xl {bg} p-3"><p class="text-[10px] text-slate-500">{l}</p><p class="text-xl font-extrabold">{v}</p></div>
							{/each}
						</div>
						<div class="mt-4 space-y-2">
							{#each [['EA', 'Emmanuel Amos', 'Malaria, FBC', 'completed', 'bg-emerald-50 text-emerald-600'], ['BZ', 'Buhari Zakari', 'Retroviral, HBsAg', 'processing', 'bg-green-50 text-green-600'], ['GR', 'Gloria Rotimi', 'Pelvic Scan', 'certified', 'bg-teal-50 text-teal-600']] as [i, n, t, s, c] (n)}
								<div class="flex items-center gap-3 rounded-xl border border-slate-100 p-2.5">
									<span class="grid size-8 place-items-center rounded-full bg-orange-500 text-[10px] font-bold text-white">{i}</span>
									<div class="flex-1"><p class="text-xs font-bold uppercase">{n}</p><p class="text-[10px] text-slate-400 uppercase">{t}</p></div>
									<span class="rounded-full px-2 py-0.5 text-[10px] font-semibold {c}">{s}</span>
								</div>
							{/each}
						</div>
					</div>
				</div>
				<div class="animate-float absolute -bottom-8 -left-10 flex items-center gap-3 rounded-2xl bg-white p-3 pr-5 text-slate-800 shadow-2xl">
					<span class="grid size-10 place-items-center rounded-full bg-emerald-500 text-white"><MessageCircle size={18} /></span>
					<div><p class="text-xs font-bold">Results sent on WhatsApp</p><p class="text-[10px] text-slate-500">RPT-20261228 · verified ✓</p></div>
				</div>
				<div class="animate-float absolute -top-6 -right-6 flex items-center gap-3 rounded-2xl bg-white p-3 pr-5 text-slate-800 shadow-2xl [animation-delay:1.5s]">
					<span class="gradient-warm grid size-10 place-items-center rounded-full text-white"><BadgePercent size={18} /></span>
					<div><p class="text-xs font-bold">Partner discount −₦1,500</p><p class="text-[10px] text-slate-500">Full Blood Count · Gold tier</p></div>
				</div>
			</div>
		</div>
	</section>

	<!-- TRUST BAR -->
	<section class="border-b border-slate-100 bg-white">
		<div class="mx-auto grid max-w-7xl gap-6 px-6 py-8 text-sm sm:grid-cols-2 lg:grid-cols-4">
			{#each [[ShieldCheck, 'Licensed professionals', 'Every report certified by MLSCN/MDCN-registered staff'], [MessageCircle, 'WhatsApp & email delivery', 'Results, invoices & receipts where patients are'], [QrCode, 'Tamper-evident PDFs', 'QR verification on every report'], [Wallet, 'Pay your way', 'Payment link, in-app, card, transfer or POS']] as [Icon, t, b] (t)}
				{const I = $derived(Icon as typeof ShieldCheck)}
				<div class="flex gap-3"><span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600"><I size={20} /></span><div><p class="font-bold text-slate-900">{t}</p><p class="text-xs text-slate-500">{b}</p></div></div>
			{/each}
		</div>
	</section>

	<!-- SERVICES -->
	<section id="services" class="mx-auto max-w-7xl px-6 py-24">
		<div class="mx-auto max-w-2xl text-center">
			<p class="text-xs font-bold tracking-widest text-brand-600 uppercase">Services</p>
			<h2 id="what-tests" class="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">What tests does GBridge offer?</h2>
			<p class="mt-4 text-slate-500">A full-spectrum diagnostic laboratory: from a malaria film to a viral load, one catalog, one request form, one certified report.</p>
		</div>
		<div class="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
			{#each services as s (s.title)}
				<div class="group card card-hover p-7">
					<span class="grid size-14 place-items-center rounded-2xl bg-gradient-to-br {s.tone} text-white shadow-lg transition group-hover:scale-110 group-hover:-rotate-6" style="box-shadow: var(--shadow-3d), 0 12px 24px -12px rgb(15 23 42 / 0.45)" aria-hidden="true"><s.icon size={28} strokeWidth={2.25} class="drop-shadow-[0_2px_1.5px_rgb(0_0_0/0.25)]" /></span>
					<h3 class="mt-5 text-lg font-bold text-slate-900">{s.title}</h3>
					<p class="mt-2 text-sm text-slate-500">{s.body}</p>
				</div>
			{/each}
		</div>
	</section>

	<!-- HOW IT WORKS -->
	<section id="how" class="bg-slate-50 py-24">
		<div class="mx-auto max-w-7xl px-6">
			<div class="max-w-2xl">
				<p class="text-xs font-bold tracking-widest text-brand-600 uppercase">How referrals work</p>
				<h2 id="how-referrals-work" class="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">How does a GBridge referral work, from request to verified result?</h2>
			</div>
			<div class="mt-14 grid gap-6 lg:grid-cols-4">
				{#each steps as s, i (s.title)}
					<div class="group relative card card-hover p-6">
						<span class="absolute top-5 right-5 text-5xl font-black text-slate-100">0{i + 1}</span>
						<Glyph emoji={s.emoji} tone="brand" class="relative" />
						<h3 class="relative mt-5 font-bold text-slate-900">{s.title}</h3>
						<p class="relative mt-2 text-sm text-slate-500">{s.body}</p>
					</div>
				{/each}
			</div>
			<div class="mt-10 grid gap-4 rounded-3xl border border-slate-200 bg-white p-6 sm:grid-cols-3">
				{#each [[Building, 'Partner clinics', 'Dashboard requests with automatic discounts'], [Stethoscope, 'Non-partner referrals', 'Paper referral captured & onboarded at our desk'], [UserRound, 'Walk-in patients', 'Vitals, assessment and tests on the spot']] as [Icon, t, b] (t)}
					{const I = $derived(Icon as typeof Building)}
					<div class="flex items-center gap-3"><I size={22} class="text-coral-500" /><div><p class="text-sm font-bold">{t}</p><p class="text-xs text-slate-500">{b}</p></div></div>
				{/each}
			</div>
		</div>
	</section>

	<!-- CLINICS -->
	<section id="clinics" class="mx-auto grid max-w-7xl items-center gap-14 px-6 py-24 lg:grid-cols-2">
		<div>
			<p class="text-xs font-bold tracking-widest text-brand-600 uppercase">For partner clinics</p>
			<h2 id="partner-benefits" class="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">What does a partner clinic get? Its own dashboard, with negotiated discounts built in.</h2>
			<ul class="mt-8 space-y-4">
				{#each ['Send test requests in seconds with pre-saved doctors & nurses', 'See your discount per test, per category and on combined tests before you send', 'Track every sample from request to certified result in real time', 'Receive results on your dashboard and by email — download the PDF anytime', 'Patient records, invoices and statements for every referral'] as f (f)}
					<li class="flex gap-3 text-slate-600"><CircleCheck size={20} class="mt-0.5 shrink-0 text-emerald-500" /> {f}</li>
				{/each}
			</ul>
			<div class="mt-8 flex gap-3"><a href="/partner" class="btn btn-primary"><Handshake size={16} /> Apply to partner</a><a href="/login" class="btn btn-outline">Partner sign-in</a></div>
		</div>
		<div class="relative">
			<div class="gradient-card rounded-[28px] p-8 text-white shadow-glow">
				<p class="text-sm text-white/75">Partner savings this month</p>
				<p class="mt-2 text-5xl font-extrabold">₦184,250</p>
				<div class="mt-8 space-y-3">
					{#each [['Full Blood Count', '−₦1,500 fixed'], ['Imaging & Radiology', '−15% category'], ['All other tests', '−10% partner rate'], ['3+ tests in one request', '−5% combined']] as [k, v] (k)}
						<div class="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3 backdrop-blur"><span class="text-sm font-semibold">{k}</span><span class="rounded-full bg-white px-3 py-1 text-xs font-bold text-brand-700">{v}</span></div>
					{/each}
				</div>
			</div>
		</div>
	</section>

	<!-- PATIENTS -->
	<section id="patients" class="bg-navy-950 py-24 text-white">
		<div class="mx-auto grid max-w-7xl gap-12 px-6 lg:grid-cols-3">
			<div>
				<p class="text-xs font-bold tracking-widest text-sky-300 uppercase">For patients</p>
				<h2 id="patient-results" class="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">How do patients get their results, wherever they are?</h2>
				<p class="mt-4 text-white/60">Get your invoice and payment link on WhatsApp, pay in-app, and receive certified results by WhatsApp, email and your personal health dashboard.</p>
				<a href="/login" class="btn btn-primary mt-8">Patient sign-in</a>
			</div>
			<div class="grid gap-5 sm:grid-cols-2 lg:col-span-2">
				{#each [[MessageCircle, 'WhatsApp delivery', 'Secure link to your certified report, the moment it is signed.'], [Mail, 'Email copies', 'Invoices, receipts and reports for your records.'], [Download, 'Downloadable PDF', 'Letterheaded, QR-verifiable report you can share with any doctor.'], [LayoutDashboard, 'Personal dashboard', 'Your full test history, invoices and profile in one place.'], [Receipt, 'Transparent pricing', 'See your partner-clinic savings on every invoice.'], [FileChartColumn, 'Smart flags', 'High/low values highlighted against reference ranges.']] as [Icon, t, b] (t)}
					{const I = $derived(Icon as typeof Mail)}
					<div class="rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur">
						<I size={22} class="text-sky-300" />
						<p class="mt-4 font-bold">{t}</p>
						<p class="mt-1 text-sm text-white/55">{b}</p>
					</div>
				{/each}
			</div>
		</div>
	</section>

	<!-- CATALOG PREVIEW -->
	<section class="mx-auto max-w-7xl px-6 py-24">
		<div class="flex flex-wrap items-end justify-between gap-4">
			<div>
				<p class="text-xs font-bold tracking-widest text-brand-600 uppercase">Popular tests</p>
				<h2 id="prices" class="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">How much do popular tests cost? Transparent, published prices.</h2>
				<p class="mt-2 text-sm text-slate-500">{catalog.data?.length ?? '45+'} tests across {categories.length || 11} categories. Partner clinics receive negotiated discounts.</p>
			</div>
			<a href="/tests" class="btn btn-outline">Full catalog <ArrowRight size={16} /></a>
		</div>
		<div class="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
			{#each featured as t (t._id)}
				<div class="card p-5">
					<span class="rounded-full bg-brand-50 px-2.5 py-1 text-[10px] font-bold text-brand-700 uppercase">{t.category}</span>
					<p class="mt-3 font-bold text-slate-900">{t.name}</p>
					<p class="mt-1 text-xs text-slate-500">{t.sampleType} · results in {t.turnaroundHours < 24 ? `${t.turnaroundHours}h` : `${Math.round(t.turnaroundHours / 24)} days`}</p>
					<p class="mt-4"><Price test={t} size="md" align="left" /></p>
				</div>
			{:else}
				{#each Array(8) as _, i (i)}<div class="h-36 animate-pulse rounded-2xl bg-slate-100"></div>{/each}
			{/each}
		</div>
	</section>

	<Faq faqs={HOME_FAQ} />

	<!-- VERIFY -->
	<section class="mx-auto max-w-7xl px-6 pb-24">
		<div class="gradient-hero relative overflow-hidden rounded-[32px] p-10 text-white sm:p-14">
			<div class="grid items-center gap-10 lg:grid-cols-2">
				<div>
					<BadgeCheck size={36} class="text-sky-300" />
					<h2 id="verify-report" class="mt-4 text-3xl font-extrabold">How do I verify a GBridge report?</h2>
					<p class="mt-3 text-white/65">Employers, embassies and doctors can confirm any report is genuine and unaltered using the 10-character code or QR on the PDF.</p>
				</div>
				<form class="flex flex-col gap-3 sm:flex-row" onsubmit={(e) => (e.preventDefault(), code.trim() && goto(`/r/${code.trim().toUpperCase()}`))}>
					<input class="flex-1 rounded-full border border-white/20 bg-white/10 px-6 py-4 font-mono tracking-widest text-white uppercase placeholder:text-white/40 focus:bg-white/15 focus:outline-none" placeholder="VERIFICATION CODE" bind:value={code} maxlength="12" />
					<button class="btn btn-primary px-8 py-4">Verify</button>
				</form>
			</div>
		</div>
	</section>
</PublicShell>
