<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { BadgePercent } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { date } from '#lib/utils/format.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';

	const q = useQuery(api.discounts.all, () => withToken());
	let term = $state('');
	let scope = $state('');
	const rows = $derived((q.data ?? []).filter((r) => (!scope || r.scope === scope) && (!term || `${r.clinicName} ${r.clinicCode} ${r.summary} ${r.label ?? ''}`.toLowerCase().includes(term.toLowerCase()))));
	const scopeLabel: Record<string, string> = { all: 'All tests', category: 'Category', test: 'Specific test', order: 'Combined tests' };
	const scopeTone: Record<string, string> = { all: 'sky', category: 'green', test: 'amber', order: 'emerald' };
</script>

<svelte:head><title>Discount rules · GBridge Lab</title></svelte:head>

<PageHeader eyebrow="Partnerships" title="Partner discount rules" info="A rule covers one test, one category or every test, and the most specific match wins. A combined-tests rule takes a further discount off the whole request once its minimums are met. A public offer is used instead only when it saves more." subtitle="Every negotiated discount across all partner clinics. Open a clinic to add or change its rules." />

<div class="card">
	<div class="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
		<SearchInput bind:value={term} placeholder="Search clinic or rule…" class="sm:w-80" />
		<select class="input select w-auto py-2 text-sm sm:ml-auto" bind:value={scope}>
			<option value="">All scopes</option>
			{#each Object.entries(scopeLabel) as [k, l] (k)}<option value={k}>{l}</option>{/each}
		</select>
	</div>
	{#if q.isLoading}
		<Loading rows={5} />
	{:else if rows.length === 0}
		<EmptyState title="No discount rules" body="Open a partner clinic and use the Discounts tab to create one." icon={BadgePercent} />
	{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Clinic</th><th>Scope</th><th>Rule</th><th>Conditions</th><th>Valid until</th><th>Status</th><th></th></tr></thead>
				<tbody>
					{#each rows as r (r._id)}
						<tr>
							<td><a href="/lab/clinics/{r.clinicId}" class="font-semibold">{r.clinicName}</a><p class="mono text-[11px] text-slate-400">{r.clinicCode}</p></td>
							<td><Badge tone={scopeTone[r.scope]}>{scopeLabel[r.scope]}</Badge></td>
							<td><p class="font-semibold">{r.summary}</p>{#if r.label}<p class="text-xs text-slate-500">{r.label}</p>{/if}</td>
							<td class="text-xs text-slate-500">{[r.minSubtotal ? `Min ₦${r.minSubtotal.toLocaleString()}` : '', r.minTests ? `Min ${r.minTests} tests` : ''].filter(Boolean).join(' · ') || '—'}</td>
							<td class="text-slate-500">{r.validUntil ? date(r.validUntil) : 'No expiry'}</td>
							<td><Badge tone={r.active ? 'emerald' : 'slate'} dot>{r.active ? 'Active' : 'Inactive'}</Badge></td>
							<td class="text-right"><a href="/lab/clinics/{r.clinicId}" class="text-sm font-semibold text-brand-600">Manage →</a></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
