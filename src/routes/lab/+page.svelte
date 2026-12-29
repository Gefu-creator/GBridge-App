<script lang="ts">
	import { onMount } from 'svelte';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Activity, BadgePercent, Building, ClipboardList, FlaskConical, Plus, RefreshCw, ShieldCheck, UserPlus, Users, Wallet } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { naira, nairaShort, ago, statusLabel } from '#lib/utils/format.ts';
	import { SOURCES } from '#convex/lib/constants.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import BarChart from '#lib/components/ui/BarChart.svelte';
	import Donut from '#lib/components/ui/Donut.svelte';
	import StatusBadge from '#lib/components/ui/StatusBadge.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import AppointmentsWidget from '#lib/components/appointments/AppointmentsWidget.svelte';

	const viewer = useViewer();
	const client = useConvexClient();
	// Start of today (the lab works in Lagos time, which is the device's time at the centre).
	const dayStart = new Date().setHours(0, 0, 0, 0);
	const q = useQuery(api.dashboard.lab, () => withToken({ dayStart }));
	let refreshing = $state(false);
	async function refresh(force = false) {
		refreshing = true;
		try {
			await client.mutation(api.dashboard.refreshLab, { token: tok(), force });
		} catch (e) {
			if (force) toast.error(e, 'Could not refresh the figures.');
		} finally {
			refreshing = false;
		}
	}
	// Lifetime figures are recalculated at most every five minutes, when someone opens this page.
	onMount(() => void refresh());
	const d = $derived(q.data);
	let metric = $state<'orders' | 'revenue'>('orders');
	const series = $derived((d?.days ?? []).map((x) => ({ label: x.day.slice(8), value: metric === 'orders' ? x.orders : x.revenue })));
	const pipeline = ['requested', 'confirmed', 'sample_collected', 'processing', 'awaiting_certification', 'certified', 'delivered'];
	const pipeColors = ['#f59e0b', '#0ea5e9', '#06b6d4', '#22c55e', '#f97316', '#10b981', '#14b8a6'];
	// A source with no requests can arrive without a count; treat it as zero so the bars stay in proportion.
	const sources = $derived(Object.entries(d?.sources ?? {}).map(([k, n]) => [k, Number(n) || 0] as const));
	const sourceTotal = $derived(sources.reduce((a, [, n]) => a + n, 0) || 1);
	const greeting = $derived(new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening');
</script>

<svelte:head><title>Lab overview · GBridge</title></svelte:head>

<PageHeader
	eyebrow="GBridge Lab"
	title="{greeting}, {viewer()?.name?.split(' ')[0] ?? ''}"
	subtitle="Work queues are live. Revenue, top tests and partner totals are recalculated every few minutes."
	infoLabel="How the lab overview works"
	info="The four cards at the top and the latest requests update the moment anything changes. Lifetime figures (revenue, discounts, top tests, partner volume) are recalculated when this page opens if they are more than five minutes old, and every morning by the Daily operations automation."
>
	{#snippet actions()}
		<button type="button" class="btn btn-ghost" onclick={() => refresh(true)} disabled={refreshing} title={d?.computedAt ? `Figures updated ${ago(d.computedAt)}` : 'Calculate figures'} aria-label="Refresh lifetime figures">
			<RefreshCw size={16} class={['transition-transform', refreshing && 'animate-spin']} />
			<span class="hidden text-xs sm:inline">{d?.computedAt ? ago(d.computedAt) : 'Refresh'}</span>
		</button>
		<a href="/lab/walk-in" class="btn btn-outline"><UserPlus size={16} /> Walk-in</a>
		<a href="/lab/orders/new" class="btn btn-primary"><Plus size={16} /> New request</a>
	{/snippet}
</PageHeader>

{#if !d}
	<Loading rows={6} />
{:else}
	<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<StatCard label="Awaiting confirmation" value={d.kpis.awaitingConfirmation} icon={ClipboardList} tone="amber" hint="{d.kpis.ordersToday} new today" href="/lab/orders?status=requested" />
		<StatCard label="In the lab" value={d.kpis.inLab} icon={FlaskConical} tone="green" hint="Collected or processing" href="/lab/results" />
		<StatCard label="Awaiting certification" value={d.kpis.awaitingCertification} icon={ShieldCheck} tone="orange" hint="Needs a certifier" href="/lab/results?tab=certify" />
		<StatCard label="Revenue this month" value={nairaShort(d.kpis.revenueMonth)} icon={Wallet} tone="emerald" hint="{naira(d.kpis.outstanding, 0)} outstanding" href="/lab/billing" />
	</div>

	<AppointmentsWidget side="lab" />

	<div class="mt-6 grid gap-6 xl:grid-cols-3">
		<div class="card card-pad xl:col-span-2">
			<div class="mb-4 flex items-center justify-between">
				<div><p class="section-title">Last 14 days</p><p class="text-xs text-slate-500">{metric === 'orders' ? 'Requests received' : 'Payments received'}</p></div>
				<div class="flex gap-1 rounded-full bg-slate-100 p-1 text-xs font-semibold">
					<button class="rounded-full px-3 py-1 {metric === 'orders' ? 'bg-white shadow' : 'text-slate-500'}" onclick={() => (metric = 'orders')}>Requests</button>
					<button class="rounded-full px-3 py-1 {metric === 'revenue' ? 'bg-white shadow' : 'text-slate-500'}" onclick={() => (metric = 'revenue')}>Revenue</button>
				</div>
			</div>
			<BarChart data={series} height={220} format={metric === 'revenue' ? nairaShort : undefined} />
		</div>
		<div class="card card-pad">
			<p class="section-title">Request pipeline</p>
			<div class="mt-4 flex justify-center">
				<Donut size={170} label={String(pipeline.reduce((s, k) => s + (d.status[k] ?? 0), 0))} sub="requests" segments={pipeline.map((k, i) => ({ label: statusLabel(k), value: d.status[k] ?? 0, color: pipeColors[i] }))} />
			</div>
			<div class="mt-4 grid grid-cols-2 gap-2 text-xs">
				{#each pipeline as k, i (k)}
					<a href="/lab/orders?status={k}" class="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-50">
						<span class="flex items-center gap-2"><span class="size-2.5 rounded-full" style="background:{pipeColors[i]}"></span>{statusLabel(k)}</span><b>{d.status[k] ?? 0}</b>
					</a>
				{/each}
			</div>
		</div>
	</div>

	<div class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<StatCard label="Active partner clinics" value={d.kpis.activeClinics} icon={Building} tone="brand" hint="{d.kpis.pendingApplications} pending applications" href="/lab/clinics" />
		<StatCard label="Registered patients" value={d.kpis.patients} icon={Users} tone="green" href="/lab/patients" />
		<StatCard label="Discounts given" value={nairaShort(d.kpis.discountsGiven)} icon={BadgePercent} tone="rose" href="/lab/discounts" />
		<StatCard label="Completed reports" value={d.kpis.completed} icon={Activity} tone="emerald" hint="{d.kpis.activeTests} active tests in catalog" />
	</div>

	<div class="mt-6 grid gap-6 xl:grid-cols-3">
		<div class="card xl:col-span-2">
			<div class="flex items-center justify-between p-5 pb-3"><p class="section-title">Latest requests</p><a href="/lab/orders" class="text-sm font-semibold text-brand-600">View all →</a></div>
			<div class="overflow-x-auto">
				<table class="table">
					<thead><tr><th>Patient</th><th>Tests</th><th>Source</th><th>Status</th><th class="text-right">Total</th></tr></thead>
					<tbody>
						{#each d.recent as r (r._id)}
							<tr class="cursor-pointer" onclick={() => (location.href = `/lab/orders/${r._id}`)}>
								<td><div class="flex items-center gap-3"><Avatar name={r.patientName} size="sm" /><div><a href="/lab/orders/{r._id}" class="font-semibold text-slate-800">{r.patientName}</a><p class="mono text-[11px] text-slate-400">{r.orderNo} · {ago(r.createdAt)}</p></div></div></td>
								<td class="max-w-[220px] truncate text-slate-600">{r.tests}</td>
								<td class="text-slate-600">{r.clinicName}</td>
								<td><StatusBadge status={r.status} /></td>
								<td class="text-right font-semibold">{naira(r.total, 0)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
		<div class="space-y-6">
			<div class="card card-pad">
				<p class="section-title">Referral sources</p>
				<div class="mt-4 space-y-3">
					{#each sources as [k, n] (k)}
						<div>
							<div class="flex justify-between text-sm"><span class="text-slate-600">{SOURCES[k as keyof typeof SOURCES]}</span><b>{n}</b></div>
							<div class="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div class="gradient-brand h-2 rounded-full transition-all duration-700" style:width="{(n / sourceTotal) * 100}%"></div></div>
						</div>
					{/each}
				</div>
			</div>
			<div class="card card-pad">
				<p class="section-title">Top tests</p>
				<ul class="mt-3 divide-y divide-slate-100">
					{#each d.topTests as t (t.code)}
						<li class="flex items-center justify-between py-2 text-sm"><span><span class="mono mr-2 text-[11px] text-brand-600">{t.code}</span>{t.name}</span><b>{t.count}</b></li>
					{/each}
				</ul>
			</div>
		</div>
	</div>

	<div class="card mt-6">
		<div class="flex items-center justify-between p-5 pb-3"><p class="section-title">Partner clinic volume</p><a href="/lab/clinics" class="text-sm font-semibold text-brand-600">All clinics →</a></div>
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Clinic</th><th class="text-right">Requests</th><th class="text-right">Billed</th><th class="text-right">Discounts</th></tr></thead>
				<tbody>
					{#each d.clinicVolume as c (c._id)}
						<tr><td><a class="font-semibold" href="/lab/clinics/{c._id}">{c.name}</a> <span class="mono text-[11px] text-slate-400">{c.code}</span></td><td class="text-right">{c.orders}</td><td class="text-right">{naira(c.billed, 0)}</td><td class="text-right text-emerald-600">{naira(c.discount, 0)}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>
{/if}
