<script lang="ts">
	import Glyph from '#lib/components/ui/Glyph.svelte';
	import { useQuery, useConvexClient } from 'convex-svelte';
	import { Play, Workflow } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { session, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { ago, dateTime } from '#lib/utils/format.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Tooltip from '#lib/components/ui/Tooltip.svelte';

	const client = useConvexClient();
	const q = useQuery(api.workflows.overview, () => withToken());
	let busy = $state<string | null>(null);

	const tone: Record<string, string> = { queued: 'slate', running: 'sky', succeeded: 'emerald', partial: 'amber', failed: 'rose', pending: 'slate' };
	const label: Record<string, string> = { queued: 'Queued', running: 'Running', succeeded: 'Succeeded', partial: 'Partly failed', failed: 'Failed', pending: 'Waiting' };
	const names = $derived(Object.fromEntries((q.data?.workflows ?? []).map((w) => [w.name, w.label])));
	const stepLabels = $derived(Object.fromEntries((q.data?.workflows ?? []).flatMap((w) => w.steps.map((s) => [s.name, s.label]))));
	const live = $derived((q.data?.runs ?? []).some((r) => r.status === 'queued' || r.status === 'running'));

	async function run(workflow?: 'hourly_care' | 'daily_operations') {
		if (!session.token) return;
		busy = workflow ?? 'all';
		try {
			const ids = await client.mutation(api.workflows.runNow, { token: session.token, workflow });
			toast.success(ids.length ? 'Workflow started' : 'Already running', ids.length ? 'Progress updates live below.' : 'Every workflow is already running.');
		} catch (e) {
			toast.error(e);
		} finally {
			busy = null;
		}
	}
	const took = (r: { startedAt: number; finishedAt?: number }) => (r.finishedAt ? `${Math.max(0.1, (r.finishedAt - r.startedAt) / 1000).toFixed(1)} s` : '…');
</script>

<svelte:head><title>Automations · GBridge Admin</title></svelte:head>

<PageHeader
	eyebrow="Admin console"
	title="Automations"
	subtitle="Scheduled workflows that keep reminders, messages, prices, billing and security tidy. Every run is recorded here."
	info="Workflows run on their own schedule. “Run now” starts one immediately; you can watch each step finish live. A failed step is recorded and never stops or undoes the others."
>
	{#snippet actions()}
		<button class="btn btn-primary" disabled={busy !== null || live} onclick={() => run()}><Play size={16} /> {live ? 'Running…' : 'Run all now'}</button>
	{/snippet}
</PageHeader>

{#if q.isLoading}
	<Loading rows={6} />
{:else if q.error}
	<EmptyState title="Unable to load automations" body={q.error.message} icon={Workflow} />
{:else if q.data}
	<div class="grid gap-4 lg:grid-cols-2">
		{#each q.data.workflows as w (w.name)}
			<section class="card card-hover flex flex-col p-5">
				<div class="flex items-start justify-between gap-3">
					<div class="min-w-0">
						<h2 class="text-lg font-bold text-slate-900">{w.label}</h2>
						<p class="text-xs font-semibold text-emerald-600"><Glyph emoji="🕒" bare plain /> {w.schedule}</p>
						<p class="mt-1 text-sm text-slate-500">{w.description}</p>
					</div>
					<button class="btn btn-outline shrink-0" disabled={busy !== null || w.last?.status === 'running' || w.last?.status === 'queued'} onclick={() => run(w.name)}><Play size={14} /> Run now</button>
				</div>
				<ul class="mt-4 space-y-2">
					{#each w.steps as s (s.name)}
						{const st = $derived(w.last?.steps.find((x) => x.name === s.name))}
						<li class="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
							<span class="mt-0.5"><Glyph emoji={st?.status === 'failed' ? '⛔' : st?.status === 'succeeded' ? '✅' : st?.status === 'running' ? '⏳' : '▫'} bare /></span>
							<span class="min-w-0 flex-1">
								<span class="flex items-center gap-1 font-semibold text-slate-700">{s.label} <Tooltip text={s.description} label="About {s.label}" /></span>
								{#if st?.detail || st?.error}<span class="block text-xs {st.error ? 'text-rose-600' : 'text-slate-500'}">{st.error ?? st.detail}</span>{/if}
							</span>
						</li>
					{/each}
				</ul>
				<p class="mt-auto pt-4 text-xs text-slate-400">
					{#if w.last}Last run {ago(w.last.startedAt)} by {w.last.triggeredByName} · <Badge tone={tone[w.last.status]} dot>{label[w.last.status]}</Badge>{:else}Not run yet{/if}
				</p>
			</section>
		{/each}
	</div>

	<section class="card mt-6">
		<div class="border-b border-slate-100 px-5 py-4"><h2 class="font-bold text-slate-900">Run history</h2><p class="text-xs text-slate-500">The latest 40 runs. History older than 90 days is removed by the security clean-up.</p></div>
		{#if q.data.runs.length === 0}
			<EmptyState title="No runs yet" body="Runs appear here when a schedule fires or you press Run now." icon={Workflow} />
		{:else}
			<div class="overflow-x-auto">
				<table class="table">
					<thead><tr><th>Started</th><th>Workflow</th><th>Trigger</th><th>Status</th><th>Steps</th><th>Took</th></tr></thead>
					<tbody>
						{#each q.data.runs as r (r._id)}
							<tr>
								<td class="whitespace-nowrap">{dateTime(r.startedAt)}</td>
								<td class="font-semibold">{names[r.workflow] ?? r.workflow}</td>
								<td class="whitespace-nowrap"><Glyph emoji={r.trigger === 'manual' ? '▶' : '🕒'} bare /> {r.trigger === 'manual' ? r.triggeredByName : 'Schedule'}</td>
								<td><Badge tone={tone[r.status]} dot>{label[r.status]}</Badge></td>
								<td class="min-w-64 text-xs text-slate-500">
									{#each r.steps as s (s.name)}<span class="mr-2 inline-block" title={s.error ?? s.detail ?? ''}><Glyph emoji={s.status === 'failed' ? '⛔' : s.status === 'succeeded' ? '✅' : s.status === 'running' ? '⏳' : '▫'} bare /> {stepLabels[s.name] ?? s.name}{#if s.affected}<b class="text-slate-700"> ({s.affected})</b>{/if}</span>{/each}
								</td>
								<td class="whitespace-nowrap">{took(r)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
{/if}
