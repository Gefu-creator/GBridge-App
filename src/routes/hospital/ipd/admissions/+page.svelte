<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { BedDouble } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { dateTime } from '#lib/utils/format.ts';
	import { ADMISSION_STATUS, PAYERS, label, tone } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';

	const q = useQuery(api.hospital.ipd.list, () => withToken({}));
	let tab = $state('admitted');
	let term = $state('');
	const rows = $derived(q.data ?? []);
	const filtered = $derived(rows.filter((r) => (tab === 'all' || (tab === 'admitted' ? r.status === 'admitted' : r.status !== 'admitted')) && (!term || `${r.patientName} ${r.patientNo} ${r.admissionNo} ${r.wardName}`.toLowerCase().includes(term.toLowerCase()))));
</script>

<svelte:head><title>Admissions · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="In-patients" title="Admissions" subtitle="Current and past in-patient stays with length of stay and payer." back="/hospital/ipd" />

<div class="card">
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
		<Tabs bind:value={tab} tabs={[{ id: 'admitted', label: 'On admission', count: rows.filter((r) => r.status === 'admitted').length }, { id: 'discharged', label: 'Discharged', count: rows.filter((r) => r.status !== 'admitted').length }, { id: 'all', label: 'All', count: rows.length }]} />
		<SearchInput bind:value={term} placeholder="Search patient, ward or number" class="w-full sm:w-72" />
	</div>
	{#if q.isLoading}<Loading rows={5} />{:else if !filtered.length}<EmptyState title="No admissions" icon={BedDouble} />{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Admission</th><th>Patient</th><th>Ward / bed</th><th>Reason</th><th>Doctor</th><th>Payer</th><th>Stay</th><th>Status</th></tr></thead>
				<tbody>
					{#each filtered as r (r._id)}
						<tr class="cursor-pointer" onclick={() => goto(`/hospital/ipd/${r._id}`)}>
							<td><p class="mono text-xs font-semibold">{r.admissionNo}</p><p class="text-[11px] text-slate-500">{dateTime(r.admittedAt)}</p></td>
							<td><div class="flex items-center gap-3"><Avatar name={r.patientName} size="sm" /><div><p class="font-semibold">{r.patientName}</p><p class="text-[11px] text-slate-500">{r.patientNo}</p></div></div></td>
							<td>{r.wardName}<p class="text-[11px] text-slate-500">{r.bedLabel}</p></td>
							<td class="max-w-56 text-sm">{r.reason}</td>
							<td class="text-sm">{r.doctorName}</td>
							<td class="text-sm">{PAYERS[r.payer]}{#if r.paCode}<p class="mono text-[11px] text-emerald-700">PA {r.paCode}</p>{/if}</td>
							<td class="font-semibold">{r.days}d</td>
							<td><Badge tone={tone(ADMISSION_STATUS, r.status)}>{label(ADMISSION_STATUS, r.status)}</Badge></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
