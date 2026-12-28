<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { History } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { dateTime } from '#lib/utils/format.ts';
	import { PAYERS, VISIT_STATUS, VISIT_TYPES, label, tone } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';

	let scope = $state<'week' | 'all'>('week');
	let term = $state('');
	let payer = $state('');
	const q = useQuery(api.hospital.opd.queue, () => withToken({ scope }));
	const rows = $derived((q.data ?? []).filter((r) => (!payer || r.payer === payer) && (!term || `${r.patientName} ${r.patientNo} ${r.visitNo} ${r.diagnoses?.join(' ') ?? ''}`.toLowerCase().includes(term.toLowerCase()))));
</script>

<svelte:head><title>Visit history · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Out-patients" title="Visit history" subtitle="Every out-patient encounter with diagnosis, doctor and payer." back="/hospital/opd" />

<div class="card">
	<div class="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
		<div class="flex gap-2">
			<button class={['chip', scope === 'week' && 'chip-active']} onclick={() => (scope = 'week')}>Last 7 days</button>
			<button class={['chip', scope === 'all' && 'chip-active']} onclick={() => (scope = 'all')}>All time</button>
		</div>
		<select class="input select w-48" bind:value={payer}><option value="">All payers</option>{#each Object.entries(PAYERS) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select>
		<SearchInput bind:value={term} placeholder="Patient, visit no. or diagnosis" class="ml-auto w-full sm:w-80" />
	</div>
	{#if q.isLoading}<Loading rows={6} />{:else if !rows.length}<EmptyState title="No visits found" icon={History} />{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Date</th><th>Visit</th><th>Patient</th><th>Type</th><th>Diagnosis</th><th>Doctor</th><th>Payer</th><th>Status</th></tr></thead>
				<tbody>
					{#each rows as r (r._id)}
						<tr class="cursor-pointer" onclick={() => goto(`/hospital/opd/${r._id}`)}>
							<td class="text-slate-500">{dateTime(r._creationTime)}</td>
							<td class="mono text-xs font-semibold">{r.visitNo}</td>
							<td><p class="font-semibold">{r.patientName}</p><p class="text-[11px] text-slate-500">{r.patientNo}</p></td>
							<td>{VISIT_TYPES[r.type]}</td>
							<td class="max-w-56 text-sm">{r.diagnoses?.join(', ') || '—'}</td>
							<td class="text-sm">{r.doctorName ?? '—'}</td>
							<td class="text-sm">{PAYERS[r.payer]}</td>
							<td><Badge tone={tone(VISIT_STATUS, r.status)}>{label(VISIT_STATUS, r.status)}</Badge></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
