<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { AlertTriangle, BadgeCheck, FileStack, HandCoins, KeyRound, ShieldCheck, Users } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { naira, nairaShort } from '#lib/utils/format.ts';
	import { CLAIM_STATUS, HOSPITAL_NAME, HOSPITAL_NHIA_CODE, label, tone } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import BarChart from '#lib/components/ui/BarChart.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';

	const q = useQuery(api.hospital.nhis.dashboard, () => withToken());
	const d = $derived(q.data);
	const maxTop = $derived(Math.max(1, ...(d?.top ?? []).map((t) => t.value)));
</script>

<svelte:head><title>NHIS & insurance · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="NHIS & Insurance" title="Insurance desk" subtitle="{HOSPITAL_NAME} · NHIA facility code {HOSPITAL_NHIA_CODE}. Eligibility, pre-authorisations, claims and capitation in one place.">
	{#snippet actions()}
		<a class="btn btn-outline" href="/hospital/nhis/enrolees"><BadgeCheck size={16} /> Verify enrolee</a>
		<a class="btn btn-primary" href="/hospital/nhis/claims"><FileStack size={16} /> Claims</a>
	{/snippet}
</PageHeader>

{#if !d}<Loading rows={6} />{:else}
	<div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<StatCard label="Active enrolees" value={d.active} icon={Users} tone="brand" hint="{d.expiringSoon} expiring in 30 days · {d.insurers} insurers" href="/hospital/nhis/enrolees" />
		<StatCard label="PA requests pending" value={d.paPending} icon={KeyRound} tone="amber" hint="{d.paApproved30} approved in 30 days" href="/hospital/nhis/preauth" />
		<StatCard label="Claims receivable" value={naira(d.receivable, 0)} icon={HandCoins} tone="violet" hint="Paid this month {naira(d.paidThisMonth, 0)}" href="/hospital/nhis/claims" />
		<StatCard label="Not yet claimed" value={naira(d.unclaimedValue, 0)} icon={AlertTriangle} tone="rose" hint="{d.unclaimed} insured bill(s) waiting" href="/hospital/nhis/claims?tab=unclaimed" />
	</div>

	<div class="grid gap-6 xl:grid-cols-3">
		<section class="card card-pad xl:col-span-2">
			<p class="section-title mb-4">Receivables by age</p>
			<BarChart data={d.aging} height={220} format={nairaShort} />
		</section>
		<section class="card card-pad">
			<p class="section-title mb-4">Owed by insurer</p>
			{#each d.top as t (t.name)}
				<div class="mb-3">
					<div class="flex justify-between text-sm"><span class="truncate">{t.name}</span><span class="font-semibold">{naira(t.value, 0)}</span></div>
					<div class="mt-1 h-2 rounded-full bg-slate-100"><div class="h-2 rounded-full gradient-brand" style="width:{(t.value / maxTop) * 100}%"></div></div>
				</div>
			{:else}<p class="text-sm text-slate-500">Nothing outstanding. </p>{/each}
		</section>
		<section class="card card-pad xl:col-span-3">
			<p class="section-title mb-4 flex items-center gap-2"><ShieldCheck size={18} class="text-emerald-600" /> Claims pipeline</p>
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
				{#each d.byStatus as s (s.status)}
					<a href="/hospital/nhis/claims?status={s.status}" class="rounded-2xl border border-slate-100 p-3 hover:border-brand-200">
						<Badge tone={tone(CLAIM_STATUS, s.status)}>{label(CLAIM_STATUS, s.status)}</Badge>
						<p class="mt-2 text-2xl font-extrabold">{s.count}</p>
						<p class="text-xs text-slate-500">{naira(s.amount, 0)}</p>
					</a>
				{/each}
			</div>
			{#if d.rejected}<p class="mt-3 text-xs text-rose-600">Rejected claims total {naira(d.rejected, 0)}. Review and resubmit where possible.</p>{/if}
		</section>
	</div>
{/if}
