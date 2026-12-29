<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { Plus } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { withToken } from '#lib/stores/session.svelte.ts';
	import { ORDER_STATUS, SOURCES } from '#convex/lib/constants.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import OrdersTable from '#lib/components/domain/OrdersTable.svelte';

	const status = $derived(page.url.searchParams.get('status') ?? '');
	const source = $derived(page.url.searchParams.get('source') ?? '');
	const q = useQuery(api.orders.list, () => withToken({ status: status || undefined, source: source || undefined }));
	const counts = useQuery(api.orders.counts, () => withToken());
	function setParam(k: string, v: string) {
		const u = new URL(page.url.href);
		if (v) u.searchParams.set(k, v);
		else u.searchParams.delete(k);
		goto(u.pathname + u.search, { replaceState: true, reset: false });
	}
</script>

<svelte:head><title>Test requests · GBridge Lab</title></svelte:head>

<PageHeader eyebrow="Laboratory" title="Test requests" info="Each request moves through: awaiting confirmation → invoiced → paid → sample collected → in the lab → awaiting certification → certified and delivered." subtitle="Every referral, manual referral and walk-in request — from confirmation to certified report.">
	{#snippet actions()}<a href="/lab/orders/new" class="btn btn-primary"><Plus size={16} /> New request</a>{/snippet}
</PageHeader>

<div class="mb-4 flex flex-wrap items-center gap-2">
	<button class="chip {status === '' ? 'chip-active' : ''}" onclick={() => setParam('status', '')}>All</button>
	<button class="chip {status === 'active' ? 'chip-active' : ''}" onclick={() => setParam('status', 'active')}>Open</button>
	{#each Object.entries(ORDER_STATUS) as [k, s] (k)}
		<button class="chip {status === k ? 'chip-active' : ''}" onclick={() => setParam('status', k)}>
			{s.label}{#if (counts.data as Record<string, number> | undefined)?.[k]}<span class="ml-1 rounded-full bg-slate-900/10 px-1.5 text-[10px]">{(counts.data as Record<string, number>)[k]}</span>{/if}
		</button>
	{/each}
	<select class="input select ml-auto w-auto py-1.5 text-sm" value={source} onchange={(e) => setParam('source', e.currentTarget.value)}>
		<option value="">All sources</option>
		{#each Object.entries(SOURCES) as [k, l] (k)}<option value={k}>{l}</option>{/each}
	</select>
</div>

<OrdersTable rows={q.data ?? []} loading={q.isLoading} base="/lab/orders" newHref="/lab/orders/new" />
