<script lang="ts">
	import Glyph from '#lib/components/ui/Glyph.svelte';
	import { useQuery } from 'convex-svelte';
	import { BadgeCheck, BadgePercent, CreditCard, FileChartColumn, FlaskConical, HeartPulse } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { ago, date, naira } from '#lib/utils/format.ts';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import StatusBadge from '#lib/components/ui/StatusBadge.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import AppointmentsWidget from '#lib/components/appointments/AppointmentsWidget.svelte';

	const q = useQuery(api.dashboard.patient, () => withToken());
	const d = $derived(q.data);
	const steps = ['requested', 'confirmed', 'sample_collected', 'processing', 'awaiting_certification', 'certified', 'delivered'];
</script>

<svelte:head><title>My health dashboard · GBridge</title></svelte:head>

{#if q.isLoading}
	<Loading rows={5} />
{:else if !d}
	<EmptyState title="No patient record linked" body="Your account is not linked to a patient record yet. Please contact GBridge." />
{:else}
	<div class="gradient-hero relative mb-6 overflow-hidden rounded-3xl p-6 text-white md:p-8">
		<p class="text-sm text-white/60">Hello,</p>
		<h1 class="text-3xl font-extrabold">{d.patient.firstName} <Glyph emoji="👋" size="sm" class="inline-grid align-middle" /></h1>
		<p class="mt-1 text-sm text-white/70">GBridge ID <span class="mono font-semibold text-white">{d.patient.patientNo}</span>{#if d.patient.clinicName} · referred by {d.patient.clinicName}{/if}</p>
		<div class="mt-4 flex flex-wrap gap-2 text-xs">
			{#if d.patient.bloodGroup}<span class="rounded-full bg-white/15 px-3 py-1">Blood group {d.patient.bloodGroup}</span>{/if}
			{#if d.patient.genotype}<span class="rounded-full bg-white/15 px-3 py-1">Genotype {d.patient.genotype}</span>{/if}
		</div>
		<HeartPulse size={140} class="absolute -right-6 -bottom-6 text-white/10" />
	</div>

	{#if d.unpaid.length}
		<div class="mb-6 space-y-3">
			{#each d.unpaid as inv (inv._id)}
				<div class="flex flex-col justify-between gap-3 rounded-2xl border border-orange-200 bg-gradient-to-r from-orange-50 to-rose-50 p-4 sm:flex-row sm:items-center">
					<div class="flex items-center gap-3"><CreditCard class="text-orange-500" /><div><p class="font-semibold">Invoice {inv.invoiceNo} — {naira(inv.total - inv.amountPaid)} due</p><p class="text-xs text-slate-500">Pay to start processing your tests · due {date(inv.dueDate)}</p></div></div>
					<a href="/pay/{inv.payToken}?from=app" class="btn btn-warm">Pay now</a>
				</div>
			{/each}
		</div>
	{/if}

	<AppointmentsWidget side="patient" />

	<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<StatCard label="Tests done" value={d.stats.tests} icon={FlaskConical} tone="brand" />
		<StatCard label="In progress" value={d.stats.inProgress} icon={HeartPulse} tone="amber" />
		<StatCard label="Certified reports" value={d.stats.reports} icon={FileChartColumn} tone="emerald" href="/patient/reports" />
		<StatCard label="Your savings" value={naira(d.stats.saved, 0)} icon={BadgePercent} tone="green" />
	</div>

	<div class="card mt-6">
		<div class="flex items-center justify-between p-5 pb-3"><p class="section-title">My tests</p><a href="/patient/reports" class="text-sm font-semibold text-brand-600">All →</a></div>
		{#if d.orders.length === 0}
			<EmptyState title="No tests yet" />
		{:else}
			<ul class="divide-y divide-slate-100">
				{#each d.orders as o (o._id)}
					{const idx = $derived(steps.indexOf(o.status))}
					<li>
						<a href="/patient/reports/{o._id}" class="flex flex-col gap-3 px-5 py-4 hover:bg-slate-50 md:flex-row md:items-center">
							<div class="min-w-0 flex-1">
								<p class="truncate font-semibold">{o.items.map((i) => i.name).join(', ')}</p>
								<p class="mono text-[11px] text-slate-400">{o.orderNo} · {ago(o._creationTime)}</p>
							</div>
							{#if idx >= 0}
								<div class="flex gap-1">{#each steps as _, i (i)}<span class="h-1.5 w-6 rounded-full {i <= idx ? 'gradient-brand' : 'bg-slate-200'}"></span>{/each}</div>
							{/if}
							<StatusBadge status={o.status} />
							{#if o.status === 'certified' || o.status === 'delivered'}<span class="flex items-center gap-1 text-xs font-semibold text-emerald-600"><BadgeCheck size={14} /> Report ready</span>{/if}
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
{/if}
