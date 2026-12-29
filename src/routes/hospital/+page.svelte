<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { BedDouble, CalendarClock, HeartPulse, Pill, Receipt, ShieldPlus, Siren, Stethoscope, Users, Wallet } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { naira, nairaShort, time } from '#lib/utils/format.ts';
	import { PAYERS, TRIAGE_LEVELS, VISIT_STATUS, label, tone } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import BarChart from '#lib/components/ui/BarChart.svelte';
	import Donut from '#lib/components/ui/Donut.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';

	const viewer = useViewer();
	const q = useQuery(api.hospital.common.overview, () => withToken());
	const d = $derived(q.data);
	const payerColor: Record<string, string> = { self: '#0ea5e9', nhis: '#10b981', hmo: '#8b5cf6', corporate: '#f59e0b' };
	const hour = new Date().getHours();
	const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
</script>

<svelte:head><title>Hospital overview · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="GBridge General Hospital" title="{greet}, {viewer().name.split(' ').slice(0, 2).join(' ')}" subtitle="Live view of out-patients, wards, pharmacy, billing and NHIS across the hospital.">
	{#snippet actions()}
		<a class="btn btn-outline" href="/hospital/appointments"><CalendarClock size={16} /> Appointments</a>
		<a class="btn btn-primary" href="/hospital/opd?checkin=1"><Stethoscope size={16} /> Check in patient</a>
	{/snippet}
</PageHeader>

{#if !d}
	<Loading rows={6} />
{:else}
	<div class="mb-6 grid gap-4 overflow-hidden rounded-3xl gradient-brand p-6 text-white shadow-glow sm:grid-cols-2 xl:grid-cols-4">
		<div><p class="text-xs tracking-wide text-white/75 uppercase">Out-patients today</p><p class="mt-1 text-4xl font-extrabold">{d.opdToday}</p><p class="text-xs text-white/80">{d.waiting} waiting · {d.inConsult} with a doctor</p></div>
		<div><p class="text-xs tracking-wide text-white/75 uppercase">Bed occupancy</p><p class="mt-1 text-4xl font-extrabold">{d.beds.rate}%</p><p class="text-xs text-white/80">{d.beds.occupied} of {d.beds.total} beds · {d.admitted} on admission</p></div>
		<div><p class="text-xs tracking-wide text-white/75 uppercase">Collected today</p><p class="mt-1 text-4xl font-extrabold">{nairaShort(d.paymentsToday)}</p><p class="text-xs text-white/80">{naira(d.revenueMonth, 0)} billed this month</p></div>
		<div><p class="text-xs tracking-wide text-white/75 uppercase">NHIS / HMO receivable</p><p class="mt-1 text-4xl font-extrabold">{nairaShort(d.claimsOutstanding)}</p><p class="text-xs text-white/80">{d.activeEnrolees} active enrolees · {d.preauthPending} PA pending</p></div>
	</div>

	<div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<StatCard label="Emergencies today" value={d.emergencies} icon={Siren} tone="rose" href="/hospital/opd" />
		<StatCard label="Appointments today" value={d.appointmentsToday} icon={CalendarClock} tone="brand" href="/hospital/appointments" />
		<StatCard label="Prescriptions to dispense" value={d.rxPending} icon={Pill} tone="violet" href="/hospital/pharmacy/prescriptions" />
		<StatCard label="Low-stock items" value={d.lowStock} icon={HeartPulse} tone="amber" href="/hospital/pharmacy/inventory" />
	</div>

	<div class="mb-6 grid gap-6 xl:grid-cols-3">
		<div class="card card-pad xl:col-span-2">
			<div class="mb-4 flex items-center justify-between"><p class="section-title">Out-patient visits · last 7 days</p><Users size={18} class="text-slate-400" /></div>
			<BarChart data={d.days} height={210} />
		</div>
		<div class="card card-pad">
			<p class="section-title mb-4">Payer mix (7 days)</p>
			<div class="flex flex-col items-center gap-4">
				<Donut segments={d.payerMix.map((p) => ({ label: PAYERS[p.payer], value: p.count, color: payerColor[p.payer] }))} label={String(d.payerMix.reduce((s, p) => s + p.count, 0))} sub="visits" />
				<div class="w-full space-y-1.5 text-sm">
					{#each d.payerMix as p (p.payer)}<div class="flex items-center justify-between"><span class="flex items-center gap-2"><span class="size-2.5 rounded-full" style="background:{payerColor[p.payer]}"></span>{PAYERS[p.payer]}</span><b>{p.count}</b></div>{/each}
				</div>
			</div>
		</div>
	</div>

	<div class="grid gap-6 xl:grid-cols-3">
		<div class="card xl:col-span-2">
			<div class="flex items-center justify-between px-5 pt-5"><p class="section-title">Today’s out-patient queue</p><a class="text-sm font-semibold text-brand-600" href="/hospital/opd">Open queue →</a></div>
			{#if !d.recent.length}
				<EmptyState title="No patients checked in yet today" icon={Stethoscope} />
			{:else}
				<div class="overflow-x-auto p-2">
					<table class="table">
						<thead><tr><th>#</th><th>Patient</th><th>Department</th><th>Triage</th><th>Status</th><th>Arrived</th></tr></thead>
						<tbody>
							{#each d.recent as v (v._id)}
								<tr class="cursor-pointer" onclick={() => goto(`/hospital/opd/${v._id}`)}>
									<td class="font-bold text-slate-400">{v.queueNo}</td>
									<td><div class="flex items-center gap-3"><Avatar name={v.patientName} size="sm" /><div><p class="font-semibold">{v.patientName}</p><p class="text-[11px] text-slate-500">{v.patientNo} · {PAYERS[v.payer]}</p></div></div></td>
									<td class="text-slate-600">{v.department}</td>
									<td>{#if v.triageLevel}<Badge tone={tone(TRIAGE_LEVELS, v.triageLevel)} dot>{label(TRIAGE_LEVELS, v.triageLevel)}</Badge>{:else}<span class="text-xs text-slate-400">—</span>{/if}</td>
									<td><Badge tone={tone(VISIT_STATUS, v.status)}>{label(VISIT_STATUS, v.status)}</Badge></td>
									<td class="text-slate-500">{time(v._creationTime)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		</div>
		<div class="card card-pad">
			<div class="mb-4 flex items-center justify-between"><p class="section-title">Ward occupancy</p><a class="text-sm font-semibold text-brand-600" href="/hospital/ipd">Bed board →</a></div>
			<div class="space-y-4">
				{#each d.wardStats as w (w._id)}
					{const pct = $derived(w.total ? Math.round((w.occupied / w.total) * 100) : 0)}
					<div>
						<div class="mb-1 flex justify-between text-sm"><span class="font-medium">{w.name}</span><span class="text-slate-500">{w.occupied}/{w.total}</span></div>
						<div class="h-2 overflow-hidden rounded-full bg-slate-100"><div class={['h-full rounded-full', pct >= 85 ? 'bg-rose-500' : pct >= 60 ? 'bg-amber-500' : 'bg-emerald-500']} style="width:{pct}%"></div></div>
					</div>
				{/each}
			</div>
			<div class="mt-6 grid grid-cols-2 gap-3 text-sm">
				<a href="/hospital/billing" class="rounded-2xl bg-slate-50 p-3 hover:bg-brand-50"><Receipt size={16} class="mb-1 text-brand-600" />Billing</a>
				<a href="/hospital/nhis" class="rounded-2xl bg-slate-50 p-3 hover:bg-brand-50"><ShieldPlus size={16} class="mb-1 text-emerald-600" />NHIS desk</a>
				<a href="/hospital/ipd/admissions" class="rounded-2xl bg-slate-50 p-3 hover:bg-brand-50"><BedDouble size={16} class="mb-1 text-violet-600" />Admissions</a>
				<a href="/hospital/billing?status=open" class="rounded-2xl bg-slate-50 p-3 hover:bg-brand-50"><Wallet size={16} class="mb-1 text-amber-600" />Open bills</a>
			</div>
		</div>
	</div>
{/if}
