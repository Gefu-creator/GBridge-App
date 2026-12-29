<script lang="ts">
	import EmojiText from '#lib/components/ui/EmojiText.svelte';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { Bell, CheckCheck } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { session, tok } from '#lib/stores/session.svelte.ts';
	import { dateTime } from '#lib/utils/format.ts';
	import PageHeader from '../ui/PageHeader.svelte';
	import EmptyState from '../ui/EmptyState.svelte';

	const client = useConvexClient();
	const notes = useQuery(api.notifications.mine, () => ({ token: session.token ?? undefined, limit: 100 }));
	async function open(id: string, link?: string) {
		await client.mutation(api.notifications.markRead, { token: tok(), id: id as any });
		if (link) goto(link);
	}
</script>

<svelte:head><title>Notifications · GBridge</title></svelte:head>

<PageHeader title="Notifications" subtitle="Real-time updates on requests, payments, discounts and results.">
	{#snippet actions()}<button class="btn btn-outline" onclick={() => client.mutation(api.notifications.markRead, { token: tok() })}><CheckCheck size={16} /> Mark all read</button>{/snippet}
</PageHeader>
<div class="card divide-y divide-slate-100 overflow-hidden">
	{#each notes.data?.items ?? [] as n (n._id)}
		<button class="flex w-full items-start gap-4 p-5 text-left hover:bg-slate-50" onclick={() => open(n._id, n.link)}>
			<span class="grid size-10 shrink-0 place-items-center rounded-full {n.read ? 'bg-slate-100 text-slate-400' : 'bg-coral-500/10 text-coral-600'}"><Bell size={16} /></span>
			<span class="flex-1"><span class="block font-semibold text-slate-800"><EmojiText text={n.title} /></span><span class="block text-sm text-slate-500">{n.body}</span></span>
			<span class="text-xs whitespace-nowrap text-slate-400">{dateTime(n._creationTime)}</span>
		</button>
	{:else}
		<EmptyState icon={Bell} title="No notifications yet" />
	{/each}
</div>
