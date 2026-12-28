<script lang="ts">
	import { BadgeCheck, FileChartColumn } from '@lucide/svelte';
	import { dateTime } from '#lib/utils/format.ts';
	import SearchInput from '../ui/SearchInput.svelte';
	import Loading from '../ui/Loading.svelte';
	import EmptyState from '../ui/EmptyState.svelte';
	import Badge from '../ui/Badge.svelte';

	type Row = { _id: string; orderId: string; reportNo: string; verificationCode: string; certifiedAt: number; certifiedBy: { name: string; title: string }; orderNo?: string; tests: string[]; patientName: string; patientNo?: string; practitioner?: string; deliveries?: unknown[] };
	let { rows, loading = false, orderBase, showPatient = true }: { rows: Row[]; loading?: boolean; orderBase: string; showPatient?: boolean } = $props();
	let term = $state('');
	const view = $derived(rows.filter((r) => !term || `${r.patientName} ${r.patientNo} ${r.reportNo} ${r.orderNo} ${r.tests.join(' ')}`.toLowerCase().includes(term.toLowerCase())));
</script>

<div class="card">
	<div class="border-b border-slate-100 p-4"><SearchInput bind:value={term} placeholder="Search reports…" class="sm:w-80" /></div>
	{#if loading}
		<Loading rows={5} />
	{:else if view.length === 0}
		<EmptyState title="No certified reports yet" body="Reports appear here as soon as a lab professional certifies them." icon={FileChartColumn} />
	{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Report</th>{#if showPatient}<th>Patient</th>{/if}<th>Tests</th><th>Requested by</th><th>Certified</th><th></th></tr></thead>
				<tbody>
					{#each view as r (r._id)}
						<tr>
							<td><p class="mono text-xs font-bold">{r.reportNo}</p><p class="mono text-[11px] text-slate-400">{r.orderNo}</p></td>
							{#if showPatient}<td><p class="font-semibold">{r.patientName}</p><p class="mono text-[11px] text-slate-400">{r.patientNo}</p></td>{/if}
							<td class="max-w-[260px]"><div class="flex flex-wrap gap-1">{#each r.tests.slice(0, 3) as t (t)}<Badge tone="sky">{t}</Badge>{/each}{#if r.tests.length > 3}<Badge>+{r.tests.length - 3}</Badge>{/if}</div></td>
							<td class="text-slate-600">{r.practitioner ?? '—'}</td>
							<td><p class="flex items-center gap-1 text-sm"><BadgeCheck size={14} class="text-emerald-500" />{r.certifiedBy.name}</p><p class="text-[11px] text-slate-400">{dateTime(r.certifiedAt)}</p></td>
							<td class="text-right"><a href="{orderBase}/{r.orderId}" class="btn btn-outline btn-sm">View report</a></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
