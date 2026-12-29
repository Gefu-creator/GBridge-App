<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { BadgePercent, CheckCircle, ClipboardList, Clock, Plus, Stethoscope, Users, Wallet } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { ago, naira } from '#lib/utils/format.ts';
	import { CLINIC_TIERS } from '#convex/lib/constants.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import BarChart from '#lib/components/ui/BarChart.svelte';
	import StatusBadge from '#lib/components/ui/StatusBadge.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';

	const viewer = useViewer();
	const q = useQuery(api.clinics.myOverview, () => withToken());
	const rules = useQuery(api.discounts.forClinic, () => withToken());
	const d = $derived(q.data);
</script>

<svelte:head><title>Clinic dashboard · GBridge</title></svelte:head>

{#if !d}
	<Loading rows={6} />
{:else}
	<div class="gradient-hero relative mb-6 overflow-hidden rounded-3xl p-6 text-white md:p-8">
		<div class="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-end">
			<div>
				<p class="text-sm text-white/60">Welcome back, {viewer()?.name?.split(' ')[0]}</p>
				<h1 class="mt-1 text-3xl font-extrabold">{d.clinic?.name}</h1>
				<p class="mt-1 text-sm text-white/70"><span class="mono">{d.clinic?.code}</span> · {d.clinic ? CLINIC_TIERS[d.clinic.tier] : ''}</p>
			</div>
			<div class="flex flex-wrap gap-2">
				<a href="/clinic/requests/new" class="btn bg-white text-navy-900 hover:bg-white/90"><Plus size={16} /> Refer a patient</a>
				<a href="/clinic/reports" class="btn bg-white/10 text-white ring-1 ring-white/25 hover:bg-white/20">View results</a>
			</div>
		</div>
		<div class="absolute -top-20 -right-20 size-72 rounded-full bg-brand-500/30 blur-3xl"></div>
	</div>

	<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<StatCard label="Requests in progress" value={d.stats.pending} icon={Clock} tone="amber" href="/clinic/requests" />
		<StatCard label="Results ready" value={d.stats.completed} icon={CheckCircle} tone="emerald" href="/clinic/reports" />
		<StatCard label="Referred patients" value={d.patients} icon={Users} tone="green" href="/clinic/patients" />
		<StatCard label="Discounts saved" value={naira(d.stats.discounts, 0)} icon={BadgePercent} tone="rose" hint="Off {naira(d.stats.gross, 0)} at list price" href="/clinic/discounts" />
	</div>

	<div class="mt-6 grid gap-6 xl:grid-cols-3">
		<div class="card card-pad xl:col-span-2">
			<p class="section-title">Referrals — last 14 days</p>
			<div class="mt-4"><BarChart data={d.days.map((x) => ({ label: x.day.slice(8), value: x.count }))} height={200} /></div>
		</div>
		<div class="card card-pad">
			<div class="flex items-center justify-between"><p class="section-title">Your partner discounts</p><a href="/clinic/discounts" class="text-sm font-semibold text-brand-600">All →</a></div>
			{#if rules.data?.length}
				<ul class="mt-3 space-y-2">
					{#each rules.data.filter((r) => r.active).slice(0, 5) as r (r._id)}
						<li class="flex items-center gap-3 rounded-xl bg-gradient-to-r from-emerald-50 to-sky-50 p-3 text-sm"><BadgePercent size={18} class="text-emerald-600" /><span class="font-semibold">{r.summary}</span></li>
					{/each}
				</ul>
			{:else}
				<p class="mt-3 text-sm text-slate-500">No discount rules yet. GBridge will set your partner rates.</p>
			{/if}
		</div>
	</div>

	<div class="mt-6 grid gap-6 xl:grid-cols-3">
		<div class="card xl:col-span-2">
			<div class="flex items-center justify-between p-5 pb-3"><p class="section-title">Recent requests</p><a href="/clinic/requests" class="text-sm font-semibold text-brand-600">All requests →</a></div>
			{#if d.recent.length === 0}
				<EmptyState title="No requests yet" body="Refer your first patient to GBridge." icon={ClipboardList}><a href="/clinic/requests/new" class="btn btn-primary mt-4">Refer a patient</a></EmptyState>
			{:else}
				<div class="overflow-x-auto"><table class="table">
					<thead><tr><th>Patient</th><th>Tests</th><th>Status</th><th class="text-right">Amount</th></tr></thead>
					<tbody>
						{#each d.recent as o (o._id)}
							<tr>
								<td><a class="font-semibold" href="/clinic/requests/{o._id}">{o.patientName}</a><p class="mono text-[11px] text-slate-400">{o.orderNo} · {ago(o._creationTime)}</p></td>
								<td class="max-w-[240px] truncate text-slate-600">{o.items.map((i) => i.name).join(', ')}</td>
								<td><StatusBadge status={o.status} /></td>
								<td class="text-right font-semibold">{naira(o.total, 0)}</td>
							</tr>
						{/each}
					</tbody>
				</table></div>
			{/if}
		</div>
		<div class="card card-pad space-y-3">
			<p class="section-title">Quick actions</p>
			{#each [['/clinic/requests/new', 'Refer a patient', ClipboardList], ['/clinic/practitioners', 'Manage doctors & nurses', Stethoscope], ['/clinic/billing', 'Invoices & payments', Wallet], ['/clinic/patients', 'Patient records', Users]] as const as [href, label, Icon] (href)}
				<a {href} class="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm font-semibold hover:border-brand-300 hover:bg-brand-50"><Icon size={18} class="text-brand-600" /> {label}</a>
			{/each}
		</div>
	</div>
{/if}
