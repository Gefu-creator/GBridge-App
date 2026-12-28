<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { CheckCircle2, FlaskConical, Hourglass, Loader, Plus } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { date } from '#lib/utils/format.ts';
	import { ORDER_STATUS } from '#convex/lib/constants.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';

	const viewer = useViewer();
	const canRequest = $derived(['super_admin', 'hospital_admin', 'doctor', 'nurse', 'records_officer'].includes(viewer().role));
	const q = useQuery(api.hospital.labs.list, () => withToken());
	let tab = $state('regular');
	let chip = $state<'all' | 'lab' | 'imaging'>('all');
	let term = $state('');
	const rows = $derived(q.data?.rows ?? []);
	const isImaging = (o: (typeof rows)[number]) => o.items.some((i) => i.category.startsWith('Imaging'));
	const filtered = $derived(
		rows.filter(
			(o) =>
				(tab === 'regular' ? o.regular : !o.regular) &&
				(chip === 'all' || (chip === 'imaging' ? isImaging(o) : !isImaging(o))) &&
				(!term || `${o.patientName} ${o.patientNo} ${o.orderNo} ${o.practitioner?.fullName ?? ''}`.toLowerCase().includes(term.toLowerCase()))
		)
	);
	const done = (s: string) => ['certified', 'delivered'].includes(s);
</script>

<svelte:head><title>Lab management · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Clinical services" title="Lab Management" subtitle="Investigations requested by hospital doctors, processed by the GBridge diagnostic lab.">
	{#snippet actions()}{#if canRequest}<a class="btn btn-primary" href="/hospital/labs/new"><Plus size={16} /> New Test Request</a>{/if}{/snippet}
</PageHeader>

<div class="mb-6 grid gap-4 sm:grid-cols-3">
	<div class="card card-pad flex items-center gap-4"><span class="grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><CheckCircle2 size={22} /></span><div><p class="text-sm text-slate-500">Test Completed</p><p class="text-2xl font-extrabold">{q.data?.counts.completed ?? 0}</p></div></div>
	<div class="card card-pad flex items-center gap-4"><span class="grid size-12 place-items-center rounded-2xl bg-sky-50 text-sky-600"><Loader size={22} /></span><div><p class="text-sm text-slate-500">In Progress</p><p class="text-2xl font-extrabold">{q.data?.counts.inProgress ?? 0}</p></div></div>
	<div class="card card-pad flex items-center gap-4"><span class="grid size-12 place-items-center rounded-2xl bg-amber-50 text-amber-600"><Hourglass size={22} /></span><div><p class="text-sm text-slate-500">Pending</p><p class="text-2xl font-extrabold">{q.data?.counts.pending ?? 0}</p></div></div>
</div>

<div class="mb-4"><Tabs bind:value={tab} tabs={[{ id: 'regular', label: 'Regular Patients', count: rows.filter((r) => r.regular).length }, { id: 'visiting', label: 'Visiting Patients', count: rows.filter((r) => !r.regular).length }]} /></div>

<div class="card">
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
		<div class="flex flex-wrap gap-2">{#each [['all', 'All requests'], ['lab', 'Lab tests'], ['imaging', 'Imaging']] as [k, l] (k)}<button class={['chip', chip === k && 'chip-active']} onclick={() => (chip = k as 'all')}>{l}</button>{/each}</div>
		<SearchInput bind:value={term} placeholder="Search requests" class="w-full sm:w-72" />
	</div>
	{#if q.isLoading}<Loading rows={5} />{:else if !filtered.length}<EmptyState title="No test requests" body="Requests from consultations, wards and walk-in referrals appear here." icon={FlaskConical} />{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Request ID</th><th>Patient</th><th>Test Type(s)</th><th>Status</th><th>Payment</th><th>Requested By</th><th>Date</th></tr></thead>
				<tbody>
					{#each filtered as o (o._id)}
						<tr class="cursor-pointer" onclick={() => goto(`/hospital/labs/${o._id}`)}>
							<td class="mono text-xs font-semibold">{o.orderNo}{#if o.priority !== 'routine'}<Badge tone="rose">{o.priority.toUpperCase()}</Badge>{/if}</td>
							<td><div class="flex items-center gap-3"><Avatar name={o.patientName} size="sm" /><div><p class="font-semibold">{o.patientName}</p><p class="text-[11px] text-slate-500">{o.patientNo}{o.patientEmail ? ` · ${o.patientEmail}` : ''}</p></div></div></td>
							<td class="max-w-64 text-sm">{o.items.map((i) => i.name).join(', ')}</td>
							<td><Badge tone={done(o.status) ? 'emerald' : ORDER_STATUS[o.status].tone} dot>{done(o.status) ? 'Completed' : ORDER_STATUS[o.status].label}</Badge></td>
							<td><Badge tone="violet">On hospital bill</Badge></td>
							<td class="text-sm">{o.practitioner?.fullName ?? o.createdByName}{#if o.practitioner?.role === 'Visiting Doctor'}<p class="text-[11px] text-slate-400">Visiting</p>{/if}</td>
							<td class="text-sm text-slate-500">{date(o._creationTime)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
