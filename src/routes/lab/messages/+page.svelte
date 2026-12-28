<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { CircleCheck, Mail, MessageCircle, RotateCw, Send } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { dateTime } from '#lib/utils/format.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';

	const client = useConvexClient();
	let status = $state('');
	const q = useQuery(api.messaging.outbox, () => withToken({ status: status || undefined, limit: 300 }));
	const prov = useQuery(api.messaging.providers, () => withToken());
	const tone: Record<string, string> = { sent: 'emerald', simulated: 'sky', queued: 'amber', failed: 'rose' };
	let viewing = $state<NonNullable<typeof q.data>[number] | null>(null);
	async function retry(id: string) {
		try {
			await client.mutation(api.messaging.retry, { token: tok(), messageId: id as Id<'messages'> });
			toast.success('Message re-queued');
		} catch (err) {
			toast.error(err);
		}
	}
</script>

<svelte:head><title>Message outbox · GBridge Lab</title></svelte:head>

<PageHeader eyebrow="Communications" title="Message outbox" subtitle="Every email and WhatsApp message sent to clinics and patients: credentials, invoices, receipts and results." />

<div class="mb-6 grid gap-4 md:grid-cols-3">
	{#each [['Email (Resend)', prov.data?.email, Mail], ['WhatsApp Cloud API', prov.data?.whatsapp, MessageCircle], ['Paystack payments', prov.data?.paystack, Send]] as const as [label, on, Icon] (label)}
		<div class="card card-pad flex items-center gap-4">
			<span class="grid size-11 place-items-center rounded-xl {on ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}"><Icon size={20} /></span>
			<div><p class="font-semibold">{label}</p><p class="text-xs {on ? 'text-emerald-600' : 'text-amber-600'}">{on ? 'Connected — live delivery' : 'Not configured — messages are simulated'}</p></div>
		</div>
	{/each}
</div>

<div class="card">
	<div class="flex flex-wrap gap-2 border-b border-slate-100 p-4">
		{#each [['', 'All'], ['sent', 'Sent'], ['simulated', 'Simulated'], ['queued', 'Queued'], ['failed', 'Failed']] as [k, l] (k)}
			<button class="chip {status === k ? 'chip-active' : ''}" onclick={() => (status = k)}>{l}</button>
		{/each}
	</div>
	{#if q.isLoading}
		<Loading rows={6} />
	{:else if !q.data?.length}
		<EmptyState title="No messages" icon={CircleCheck} />
	{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Channel</th><th>To</th><th>Subject / message</th><th>Type</th><th>Status</th><th>Time</th><th></th></tr></thead>
				<tbody>
					{#each q.data as m (m._id)}
						<tr class="cursor-pointer" onclick={() => (viewing = m)}>
							<td>{#if m.channel === 'email'}<Mail size={16} class="text-sky-500" />{:else}<MessageCircle size={16} class="text-emerald-500" />{/if}</td>
							<td class="text-slate-700">{m.to}</td>
							<td class="max-w-[320px]"><p class="truncate font-semibold">{m.subject ?? m.body.slice(0, 60)}</p>{#if m.error}<p class="truncate text-[11px] text-rose-500">{m.error}</p>{/if}</td>
							<td class="text-xs text-slate-500">{m.kind}</td>
							<td><Badge tone={tone[m.status]} dot>{m.status}</Badge></td>
							<td class="text-xs whitespace-nowrap text-slate-500">{dateTime(m.sentAt ?? m._creationTime)}</td>
							<td>{#if m.status === 'failed'}<button class="btn btn-ghost btn-sm" onclick={(e) => (e.stopPropagation(), retry(m._id))}><RotateCw size={14} /> Retry</button>{/if}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<Modal open={!!viewing} onclose={() => (viewing = null)} title={viewing?.subject ?? 'WhatsApp message'} subtitle="To {viewing?.to ?? ''} · {viewing?.channel ?? ''}" size="md">
	{#if viewing}
		<pre class="rounded-xl bg-slate-50 p-4 font-sans text-sm whitespace-pre-wrap text-slate-700">{viewing.body}</pre>
		{#if viewing.link}<a href={viewing.link} target="_blank" rel="noreferrer" class="mt-3 inline-block text-sm font-semibold break-all text-brand-600">{viewing.link}</a>{/if}
	{/if}
</Modal>
