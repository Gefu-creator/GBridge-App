<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { ScrollText } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { dateTime } from '#lib/utils/format.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';

	let entity = $state('');
	let term = $state('');
	const q = useQuery(api.admin.auditLogs, () => withToken({ entity: entity || undefined, limit: 500 }));
	const rows = $derived((q.data ?? []).filter((l) => !term || `${l.actorName} ${l.action} ${l.detail ?? ''}`.toLowerCase().includes(term.toLowerCase())));
	const entities = ['orders', 'patients', 'clinics', 'invoices', 'reports', 'users', 'tests', 'discountRules', 'settings', 'encounters'];
	const tone: Record<string, string> = { orders: 'sky', patients: 'green', clinics: 'amber', invoices: 'emerald', reports: 'teal', users: 'rose' };
</script>

<svelte:head><title>Audit trail · GBridge Admin</title></svelte:head>

<PageHeader eyebrow="Admin console" title="Audit trail" info="Sign-ins, price changes, certifications, payments, refunds and account changes are written here and cannot be edited or deleted." subtitle="Immutable record of who did what, and when — for compliance and quality assurance." />

<div class="card">
	<div class="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
		<SearchInput bind:value={term} placeholder="Search actor, action or detail…" class="sm:w-80" />
		<select class="input select w-auto py-2 text-sm sm:ml-auto" bind:value={entity}>
			<option value="">All records</option>
			{#each entities as e (e)}<option>{e}</option>{/each}
		</select>
	</div>
	{#if q.isLoading}
		<Loading rows={8} />
	{:else if rows.length === 0}
		<EmptyState title="No audit entries" icon={ScrollText} />
	{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Record</th><th>Detail</th></tr></thead>
				<tbody>
					{#each rows as l (l._id)}
						<tr>
							<td class="text-xs whitespace-nowrap text-slate-500">{dateTime(l._creationTime)}</td>
							<td class="font-semibold">{l.actorName}</td>
							<td>{l.action.replace(/_/g, ' ')}</td>
							<td><Badge tone={tone[l.entity] ?? 'slate'}>{l.entity}</Badge></td>
							<td class="max-w-[360px] truncate text-xs text-slate-500" title={l.detail}>{l.detail ?? '—'}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
