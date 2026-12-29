<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Building, Check, Plus, X } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { ADMIN_ROLES, CLINIC_TIERS } from '#convex/lib/constants.ts';
	import { date, nairaShort } from '#lib/utils/format.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import CredentialsModal from '#lib/components/domain/CredentialsModal.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const q = useQuery(api.clinics.list, () => withToken());
	// Partner totals come from the lab snapshot; recalculate it if it is more than five minutes old.
	$effect(() => {
		const t = tok();
		if (t) client.mutation(api.dashboard.refreshLab, { token: t }).catch(() => {});
	});
	let tab = $state('active');
	let term = $state('');
	const all = $derived(q.data ?? []);
	const rows = $derived(all.filter((c) => c.status === tab && (!term || `${c.name} ${c.code} ${c.state} ${c.email}`.toLowerCase().includes(term.toLowerCase()))));
	const canAdmin = $derived(ADMIN_ROLES.includes(viewer()?.role));
	const tierTone: Record<string, string> = { standard: 'slate', silver: 'sky', gold: 'amber', platinum: 'green' };

	let reviewing = $state<(typeof all)[number] | null>(null);
	let decision = $state({ adminName: '', adminEmail: '', reason: '' });
	let busy = $state(false);
	let creds = $state<{ email: string; password: string } | null>(null);
	let credOpen = $state(false);
	let credName = $state('');

	function openReview(c: (typeof all)[number]) {
		reviewing = c;
		decision = { adminName: c.contactPerson, adminEmail: c.email, reason: '' };
	}
	async function decide(kind: 'approve' | 'reject') {
		if (!reviewing) return;
		busy = true;
		try {
			const res = await client.mutation(api.clinics.review, { token: tok(), id: reviewing._id as Id<'clinics'>, decision: kind, ...(kind === 'approve' ? { adminName: decision.adminName, adminEmail: decision.adminEmail } : { reason: decision.reason || undefined }) });
			toast.success(kind === 'approve' ? 'Clinic approved & activated' : 'Application rejected');
			if (res && 'password' in res && res.password) {
				creds = { email: res.email, password: res.password };
				credName = decision.adminName;
				credOpen = true;
			}
			reviewing = null;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Partner clinics · GBridge Lab</title></svelte:head>

<PageHeader eyebrow="Partnerships" title="Partner clinics" subtitle="Onboarded and applying facilities, their volume, discounts and account status.">
	{#snippet actions()}<a href="/lab/clinics/new" class="btn btn-primary"><Plus size={16} /> Onboard clinic</a>{/snippet}
</PageHeader>

<div class="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
	<Tabs
		bind:value={tab}
		tabs={[
			{ id: 'active', label: 'Active', count: all.filter((c) => c.status === 'active').length },
			{ id: 'pending', label: 'Applications', count: all.filter((c) => c.status === 'pending').length },
			{ id: 'suspended', label: 'Suspended', count: all.filter((c) => c.status === 'suspended').length },
			{ id: 'rejected', label: 'Rejected', count: all.filter((c) => c.status === 'rejected').length }
		]}
	/>
	<SearchInput bind:value={term} placeholder="Search clinics…" class="md:w-72" />
</div>

{#if q.isLoading}
	<Loading rows={4} />
{:else if rows.length === 0}
	<div class="card"><EmptyState title="No clinics here" body={tab === 'pending' ? 'New partnership applications from the website will appear here.' : 'Onboard a clinic to get started.'} icon={Building} /></div>
{:else}
	<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
		{#each rows as c (c._id)}
			<div class="card card-pad flex flex-col transition hover:-translate-y-0.5 hover:shadow-soft">
				<div class="flex items-start justify-between gap-3">
					<div class="min-w-0">
						<a href="/lab/clinics/{c._id}" class="block truncate text-lg font-bold text-slate-900 hover:text-brand-700">{c.name}</a>
						<p class="mono text-xs text-slate-400">{c.code} · {c.facilityType}</p>
					</div>
					<Badge tone={tierTone[c.tier]}>{CLINIC_TIERS[c.tier as keyof typeof CLINIC_TIERS] ?? c.tier}</Badge>
				</div>
				<p class="mt-2 text-sm text-slate-500">{c.city ? `${c.city}, ` : ''}{c.state} · Reg. {c.registrationNumber}</p>
				{#if c.status === 'pending'}
					<p class="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Applied {date(c._creationTime)} · Medical director {c.medicalDirector} ({c.medicalDirectorLicense})</p>
					{#if canAdmin}
						<div class="mt-auto flex gap-2 pt-4">
							<button class="btn btn-success btn-sm flex-1" onclick={() => openReview(c)}><Check size={14} /> Review</button>
							<a class="btn btn-outline btn-sm" href="/lab/clinics/{c._id}">Details</a>
						</div>
					{/if}
				{:else}
					<div class="mt-4 grid grid-cols-3 gap-2 text-center">
						<div class="rounded-xl bg-slate-50 p-2"><p class="text-lg font-extrabold">{c.stats.orders}</p><p class="text-[10px] text-slate-500 uppercase">Requests</p></div>
						<div class="rounded-xl bg-slate-50 p-2"><p class="text-lg font-extrabold">{nairaShort(c.stats.billed)}</p><p class="text-[10px] text-slate-500 uppercase">Billed</p></div>
						<div class="rounded-xl bg-emerald-50 p-2"><p class="text-lg font-extrabold text-emerald-700">{nairaShort(c.stats.discounts)}</p><p class="text-[10px] text-emerald-700 uppercase">Discount</p></div>
					</div>
					<div class="mt-auto flex items-center justify-between pt-4 text-xs text-slate-500">
						<span>{c.rules} discount rule{c.rules === 1 ? '' : 's'} · {c.billingMode === 'clinic_postpaid' ? 'Postpaid' : 'Patient pays'}</span>
						<a class="font-semibold text-brand-600" href="/lab/clinics/{c._id}">Open →</a>
					</div>
				{/if}
			</div>
		{/each}
	</div>
{/if}

<Modal open={!!reviewing} onclose={() => (reviewing = null)} title="Review partnership application" subtitle={reviewing?.name} size="md">
	{#if reviewing}
		<dl class="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
			<div><dt class="text-xs text-slate-500">Registration</dt><dd class="font-semibold">{reviewing.registrationBody} · {reviewing.registrationNumber}</dd></div>
			<div><dt class="text-xs text-slate-500">CAC</dt><dd class="font-semibold">{reviewing.cacNumber ?? '—'}</dd></div>
			<div><dt class="text-xs text-slate-500">Medical director</dt><dd class="font-semibold">{reviewing.medicalDirector}</dd></div>
			<div><dt class="text-xs text-slate-500">Licence</dt><dd class="font-semibold">{reviewing.medicalDirectorLicense}</dd></div>
			<div class="col-span-2"><dt class="text-xs text-slate-500">Address</dt><dd>{reviewing.address}, {reviewing.state}</dd></div>
			{#if reviewing.notes}<div class="col-span-2"><dt class="text-xs text-slate-500">Message</dt><dd>{reviewing.notes}</dd></div>{/if}
		</dl>
		<p class="mt-4 text-xs font-semibold text-slate-500 uppercase">Clinic administrator login (on approval)</p>
		<div class="mt-2 grid gap-3 sm:grid-cols-2">
			<Field label="Admin name"><input class="input" bind:value={decision.adminName} /></Field>
			<Field label="Admin email"><input class="input" type="email" bind:value={decision.adminEmail} /></Field>
		</div>
		<Field label="Rejection reason (if rejecting)" class="mt-3"><input class="input" bind:value={decision.reason} /></Field>
	{/if}
	{#snippet footer()}
		<button class="btn btn-danger" disabled={busy} onclick={() => decide('reject')}><X size={16} /> Reject</button>
		<button class="btn btn-success" disabled={busy} onclick={() => decide('approve')}><Check size={16} /> Approve & create login</button>
	{/snippet}
</Modal>

<CredentialsModal bind:open={credOpen} account={creds} name={credName} title="Clinic login created" />
