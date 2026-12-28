<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { Clock, FlaskConical, Info } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { naira } from '#lib/utils/format.ts';
	import PublicShell from '#lib/components/landing/PublicShell.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';

	const catalog = useQuery(api.catalog.list, {});
	let term = $state('');
	let cat = $state('');
	const cats = $derived([...new Set((catalog.data ?? []).map((t) => t.category))]);
	const rows = $derived(
		(catalog.data ?? []).filter(
			(t) => (!cat || t.category === cat) && (!term || `${t.name} ${t.code} ${t.description ?? ''}`.toLowerCase().includes(term.toLowerCase()))
		)
	);
	const tat = (h: number) => (h < 24 ? `${h} hrs` : `${Math.round(h / 24)} day${h >= 48 ? 's' : ''}`);
</script>

<svelte:head><title>Test catalog & prices · GBridge Diagnostics</title></svelte:head>

<PublicShell>
	<section class="gradient-hero px-6 pt-32 pb-16 text-white">
		<div class="mx-auto max-w-6xl">
			<p class="text-sm font-semibold tracking-widest text-sky-300 uppercase">Test catalog</p>
			<h1 class="mt-2 text-4xl font-extrabold md:text-5xl">Transparent prices. Certified results.</h1>
			<p class="mt-3 max-w-2xl text-white/70">Standard walk-in prices in Naira. Partner clinics receive negotiated discounts that are applied automatically on every referral.</p>
		</div>
	</section>
	<section class="mx-auto -mt-8 max-w-6xl px-6 pb-20">
		<div class="card card-pad">
			<div class="flex flex-col gap-3 md:flex-row md:items-center">
				<SearchInput bind:value={term} placeholder="Search by test name or code…" class="md:w-80" />
				<div class="flex flex-wrap gap-2">
					<button class="chip {cat === '' ? 'chip-active' : ''}" onclick={() => (cat = '')}>All</button>
					{#each cats as c (c)}<button class="chip {cat === c ? 'chip-active' : ''}" onclick={() => (cat = c)}>{c}</button>{/each}
				</div>
			</div>
			{#if catalog.isLoading}
				<Loading rows={6} />
			{:else if rows.length === 0}
				<EmptyState title="No tests match" body="Try another search term or category." icon={FlaskConical} />
			{:else}
				<div class="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
					{#each rows as t (t._id)}
						<article class="group rounded-2xl border border-slate-200 p-5 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-soft">
							<div class="flex items-start justify-between gap-3">
								<div>
									<p class="mono text-[11px] font-bold text-brand-600">{t.code}</p>
									<h3 class="mt-1 font-bold text-slate-900">{t.name}</h3>
								</div>
								<p class="text-lg font-extrabold whitespace-nowrap text-slate-900">{naira(t.price)}</p>
							</div>
							{#if t.description}<p class="mt-2 line-clamp-2 text-sm text-slate-500">{t.description}</p>{/if}
							<div class="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold">
								<span class="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{t.category}</span>
								<span class="rounded-full bg-sky-50 px-2.5 py-1 text-sky-700">{t.sampleType}</span>
								<span class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700"><Clock size={12} /> {tat(t.turnaroundHours)}</span>
							</div>
							{#if t.preparation}<p class="mt-3 flex gap-1.5 text-xs text-amber-700"><Info size={14} class="shrink-0" /> {t.preparation}</p>{/if}
						</article>
					{/each}
				</div>
			{/if}
		</div>
		<div class="gradient-brand mt-10 flex flex-col items-start justify-between gap-4 rounded-3xl p-8 text-white md:flex-row md:items-center">
			<div>
				<p class="text-2xl font-extrabold">Run a clinic or hospital?</p>
				<p class="text-white/80">Partner with GBridge for discounted rates, a referral dashboard and results delivered back to you.</p>
			</div>
			<a href="/partner" class="btn bg-white text-brand-700 hover:bg-white/90">Apply for partnership</a>
		</div>
	</section>
</PublicShell>
