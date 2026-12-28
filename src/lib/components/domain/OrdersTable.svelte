<script lang="ts">
	import { ChevronRight, Plus } from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { dateTime, time } from '#lib/utils/format.ts';
	import Avatar from '../ui/Avatar.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import SearchInput from '../ui/SearchInput.svelte';
	import EmptyState from '../ui/EmptyState.svelte';
	import Loading from '../ui/Loading.svelte';
	import Badge from '../ui/Badge.svelte';

	type Row = {
		_id: string;
		orderNo: string;
		patientName: string;
		patientNo: string;
		patientEmail?: string;
		clinicName: string;
		items: { name: string; category: string }[];
		status: string;
		paymentStatus: string;
		priority: string;
		total: number;
		practitioner?: { fullName: string };
		createdByName: string;
		_creationTime: number;
	};

	let {
		rows,
		loading = false,
		base,
		title = 'Test Requests & Details',
		newHref,
		showClinic = true
	}: { rows: Row[]; loading?: boolean; base: string; title?: string; newHref?: string; showClinic?: boolean } = $props();

	let term = $state('');
	let kind = $state<'all' | 'lab' | 'imaging'>('all');
	let pageSize = $state(20);
	let pageNo = $state(1);

	const filtered = $derived(
		rows.filter((r) => {
			const t = term.trim().toLowerCase();
			const imaging = r.items.some((i) => i.category === 'Imaging & Radiology');
			if (kind === 'imaging' && !imaging) return false;
			if (kind === 'lab' && r.items.every((i) => i.category === 'Imaging & Radiology')) return false;
			return !t || [r.orderNo, r.patientName, r.patientNo, r.clinicName, r.practitioner?.fullName, ...r.items.map((i) => i.name)].some((x) => x?.toLowerCase().includes(t));
		})
	);
	const pages = $derived(Math.max(1, Math.ceil(filtered.length / pageSize)));
	const view = $derived(filtered.slice((pageNo - 1) * pageSize, pageNo * pageSize));
	$effect(() => {
		term;
		kind;
		pageNo = 1;
	});
</script>

<div class="card overflow-hidden">
	<div class="flex flex-wrap items-center gap-3 border-b border-slate-100 p-5">
		<div class="flex gap-2">
			<button class="chip {kind === 'all' ? 'chip-active' : ''}" onclick={() => (kind = 'all')}>All requests</button>
			<button class="chip {kind === 'lab' ? 'chip-active' : ''}" onclick={() => (kind = 'lab')}>Lab tests</button>
			<button class="chip {kind === 'imaging' ? 'chip-active' : ''}" onclick={() => (kind = 'imaging')}>Imaging</button>
		</div>
	</div>
	<div class="flex flex-wrap items-center gap-3 px-5 pt-4 pb-2">
		<h3 class="font-bold text-slate-900">{title}</h3>
		<span class="rounded-full bg-brand-500 px-2 py-0.5 text-[11px] font-bold text-white">{filtered.length}</span>
		<SearchInput bind:value={term} placeholder="Search patient, request ID, test…" class="w-full sm:w-72" />
		{#if newHref}<a href={newHref} class="btn btn-solid ml-auto"><Plus size={16} /> New Test Request</a>{/if}
	</div>
	{#if loading}
		<Loading rows={6} />
	{:else if !filtered.length}
		<EmptyState title="No requests found" body={term ? 'Try another search term.' : 'New test requests will appear here in real time.'} />
	{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead>
					<tr>
						<th>Request ID</th>
						<th>Patient</th>
						<th>Test Type(s)</th>
						<th>Status</th>
						<th>Payment</th>
						{#if showClinic}<th>Requested By</th>{/if}
						<th>Requested Date & Time</th>
						<th></th>
					</tr>
				</thead>
				<tbody>
					{#each view as r (r._id)}
						<tr class="cursor-pointer" onclick={() => goto(`${base}/${r._id}`)}>
							<td class="mono text-slate-600">
								<span class="block max-w-28 leading-snug">{r.orderNo}</span>
								{#if r.priority !== 'routine'}<Badge tone={r.priority === 'stat' ? 'rose' : 'amber'} class="mt-1">{r.priority.toUpperCase()}</Badge>{/if}
							</td>
							<td>
								<div class="flex items-center gap-3">
									<Avatar name={r.patientName} size="sm" />
									<div class="min-w-0">
										<p class="truncate text-[13px] font-bold text-slate-800 uppercase">{r.patientName}</p>
										<p class="truncate text-[11px] text-slate-500">{r.patientNo}{r.patientEmail ? ` || ${r.patientEmail}` : ''}</p>
									</div>
								</div>
							</td>
							<td class="max-w-72 text-[12px] font-medium text-slate-600 uppercase">{r.items.map((i) => i.name).join(', ')}</td>
							<td><StatusBadge status={r.status} /></td>
							<td><StatusBadge status={r.paymentStatus} kind="payment" /></td>
							{#if showClinic}
								<td class="text-[12px] text-slate-600 uppercase"><span class="block max-w-44">{r.practitioner?.fullName ?? r.createdByName}</span><span class="block text-[10px] text-slate-400">{r.clinicName}</span></td>
							{/if}
							<td class="text-[12px] whitespace-nowrap text-slate-600">{dateTime(r._creationTime).split(',').slice(0, 2).join(',')}<span class="block text-[11px] text-slate-400">{time(r._creationTime)}</span></td>
							<td><ChevronRight size={16} class="text-slate-400" /></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
			<label class="flex items-center gap-2 text-sm text-slate-500">
				Showing
				<select class="input w-auto rounded-full py-1.5" bind:value={pageSize}>
					{#each [10, 20, 50, 100] as n (n)}<option value={n}>{n} Entries</option>{/each}
				</select>
			</label>
			<div class="flex gap-1.5">
				{#each Array(pages) as _, i (i)}
					<button class="grid size-8 place-items-center rounded-full text-sm font-semibold {pageNo === i + 1 ? 'bg-brand-500 text-white' : 'text-slate-500 hover:bg-slate-100'}" onclick={() => (pageNo = i + 1)}>{i + 1}</button>
				{/each}
			</div>
		</div>
	{/if}
</div>
