<script lang="ts">
	import { onMount } from 'svelte';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Activity, KeyRound, Mail, MessageCircle, ShieldCheck, UserX, Users, Wallet } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { ROLES } from '#convex/lib/constants.ts';
	import { ago } from '#lib/utils/format.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';

	const q = useQuery(api.admin.systemStats, () => withToken());
	const client = useConvexClient();
	// Delivered-message totals come from the lab snapshot; refresh it if stale.
	onMount(() => void client.mutation(api.dashboard.refreshLab, { token: tok() }).catch(() => {}));
	const d = $derived(q.data);
</script>

<svelte:head><title>Admin console · GBridge</title></svelte:head>

<PageHeader eyebrow="Enterprise" title="Admin console" subtitle="Accounts, security, integrations and the audit trail for the whole GBridge platform." />

{#if !d}
	<Loading rows={5} />
{:else}
	<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<StatCard label="User accounts" value={d.users} icon={Users} tone="brand" href="/admin/users" />
		<StatCard label="Active sessions" value={d.activeSessions} icon={KeyRound} tone="green" />
		<StatCard label="Suspended accounts" value={d.suspended} icon={UserX} tone="rose" href="/admin/users" />
		<StatCard label="Messages failed" value={d.messages.failed ?? 0} icon={Activity} tone="amber" href="/lab/messages" hint="{(d.messages.sent ?? 0) + (d.messages.simulated ?? 0)} delivered/simulated" />
	</div>
	<div class="mt-6 grid gap-6 xl:grid-cols-3">
		<div class="card card-pad">
			<p class="section-title">Accounts by role</p>
			<ul class="mt-3 divide-y divide-slate-100">
				{#each Object.entries(d.roleCounts).sort((a, b) => b[1] - a[1]) as [r, n] (r)}
					<li class="flex justify-between py-2 text-sm"><span>{ROLES[r as keyof typeof ROLES] ?? r}</span><b>{n}</b></li>
				{/each}
			</ul>
		</div>
		<div class="card card-pad">
			<p class="section-title">Integrations</p>
			<div class="mt-3 space-y-3">
				{#each [['Email — Resend', d.providers.email, Mail, 'RESEND_API_KEY, EMAIL_FROM'], ['WhatsApp Cloud API', d.providers.whatsapp, MessageCircle, 'WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID'], ['Paystack', d.providers.paystack, Wallet, 'PAYSTACK_SECRET_KEY']] as const as [label, on, Icon, env] (label)}
					<div class="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
						<Icon size={18} class={on ? 'text-emerald-600' : 'text-amber-500'} />
						<div class="text-sm"><p class="font-semibold">{label}</p><p class="text-xs {on ? 'text-emerald-600' : 'text-amber-600'}">{on ? 'Connected' : `Simulated — set ${env} in Convex env`}</p></div>
					</div>
				{/each}
				<p class="text-xs text-slate-500">Public site URL for links: <span class="mono">{d.providers.siteUrl}</span></p>
			</div>
		</div>
		<div class="card card-pad">
			<div class="flex items-center justify-between"><p class="section-title">Recent activity</p><a href="/admin/audit" class="text-sm font-semibold text-brand-600">Audit trail →</a></div>
			<ul class="mt-3 space-y-3">
				{#each d.recentActivity as l (l._id)}
					<li class="flex gap-3 text-sm"><ShieldCheck size={16} class="mt-0.5 shrink-0 text-brand-500" /><span><b>{l.actorName}</b> {l.action.replace(/_/g, ' ')}{l.detail ? ` · ${l.detail}` : ''}<span class="block text-xs text-slate-400">{ago(l._creationTime)}</span></span></li>
				{/each}
			</ul>
		</div>
	</div>
{/if}
