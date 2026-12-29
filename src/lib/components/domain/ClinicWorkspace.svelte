<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Ban, CheckCircle, Mail, MapPin, Pencil, Phone, Plus, ShieldCheck, UserPlus } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { blankClinic, clinicCore, type ClinicInput } from '#lib/forms.ts';
	import { BILLING_MODES, CLINIC_TIERS, ROLES } from '#convex/lib/constants.ts';
	import { ago, date, naira } from '#lib/utils/format.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import PageHeader from '../ui/PageHeader.svelte';
	import StatCard from '../ui/StatCard.svelte';
	import Tabs from '../ui/Tabs.svelte';
	import Badge from '../ui/Badge.svelte';
	import Modal from '../ui/Modal.svelte';
	import Field from '../ui/Field.svelte';
	import Loading from '../ui/Loading.svelte';
	import ClinicForm from './ClinicForm.svelte';
	import CredentialsModal from './CredentialsModal.svelte';
	import PractitionerManager from './PractitionerManager.svelte';
	import DiscountManager from './DiscountManager.svelte';
	import OrdersTable from './OrdersTable.svelte';
	import InvoicesTable from './InvoicesTable.svelte';

	let { id, portal, back }: { id?: string; portal: 'lab' | 'clinic'; back?: string } = $props();
	const client = useConvexClient();
	const q = useQuery(api.clinics.get, () => ({ token: tok(), id: id as Id<'clinics'> | undefined }));
	const c = $derived(q.data?.clinic);
	const clinicId = $derived(c?._id as string | undefined);
	const orders = useQuery(api.orders.list, () => (clinicId ? { token: tok(), clinicId: clinicId as Id<'clinics'> } : 'skip'));
	const invoices = useQuery(api.billing.invoices, () => (clinicId ? { token: tok(), clinicId: clinicId as Id<'clinics'> } : 'skip'));
	const lab = $derived(portal === 'lab');
	const viewer = useViewer();
	const canEdit = $derived(lab || viewer()?.role === 'clinic_admin');
	let tab = $state('overview');

	let editOpen = $state(false);
	let edit = $state<ClinicInput>(blankClinic());
	let busy = $state(false);
	let userOpen = $state(false);
	let nu = $state({ name: '', email: '', phone: '', role: 'clinic_staff' as 'clinic_admin' | 'clinic_staff', sendCredentials: true });
	let creds = $state<{ email: string; password: string } | null>(null);
	let credOpen = $state(false);
	let credName = $state('');

	function openEdit() {
		if (!c) return;
		const b = blankClinic();
		for (const k of Object.keys(b) as (keyof ClinicInput)[]) {
			const v = (c as Record<string, unknown>)[k];
			if (v !== undefined && v !== null) (b as Record<string, unknown>)[k] = typeof b[k] === 'string' ? String(v) : v;
		}
		edit = b;
		editOpen = true;
	}
	async function saveEdit() {
		busy = true;
		try {
			await client.mutation(api.clinics.update, {
				token: tok(),
				id: lab ? (clinicId as Id<'clinics'>) : undefined,
				...clinicCore(edit),
				...(lab ? { billingMode: edit.billingMode, tier: edit.tier, notes: edit.notes || undefined } : {})
			});
			toast.success('Clinic profile updated');
			editOpen = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	async function setStatus(status: 'active' | 'suspended') {
		try {
			await client.mutation(api.clinics.setStatus, { token: tok(), id: clinicId as Id<'clinics'>, status });
			toast.success(status === 'active' ? 'Clinic reactivated' : 'Clinic suspended');
		} catch (err) {
			toast.error(err);
		}
	}
	async function addUser(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			const res = await client.mutation(api.clinics.addClinicUser, { token: tok(), clinicId: lab ? (clinicId as Id<'clinics'>) : undefined, ...nu, phone: nu.phone || undefined });
			creds = { email: res.email, password: res.password };
			credName = nu.name;
			userOpen = false;
			credOpen = true;
			nu = { name: '', email: '', phone: '', role: 'clinic_staff', sendCredentials: true };
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	const statusTone: Record<string, string> = { active: 'emerald', pending: 'amber', suspended: 'rose', rejected: 'slate' };
</script>

{#if q.isLoading || !c}
	<Loading rows={5} />
{:else}
	<PageHeader {back} eyebrow={lab ? `Partner clinic · ${c.code}` : `Partner ID · ${c.code}`} title={c.name} subtitle="{c.facilityType} · {c.city ? `${c.city}, ` : ''}{c.state}">
		{#snippet actions()}
			<Badge tone={statusTone[c.status]} dot>{c.status}</Badge>
			{#if canEdit}<button class="btn btn-outline" onclick={openEdit}><Pencil size={16} /> Edit profile</button>{/if}
			{#if lab && c.status === 'active'}<a href="/lab/orders/new" class="btn btn-primary"><Plus size={16} /> New request</a>{/if}
			{#if lab && c.status === 'active'}<button class="btn btn-ghost text-rose-600" onclick={() => setStatus('suspended')}><Ban size={16} /> Suspend</button>{/if}
			{#if lab && c.status === 'suspended'}<button class="btn btn-success" onclick={() => setStatus('active')}><CheckCircle size={16} /> Reactivate</button>{/if}
		{/snippet}
	</PageHeader>

	<div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<StatCard label="Requests" value={q.data!.stats.orders} tone="brand" hint="{q.data!.stats.pending} in progress" />
		<StatCard label="Completed" value={q.data!.stats.completed} tone="emerald" />
		<StatCard label="Total billed" value={naira(q.data!.stats.billed, 0)} tone="green" hint="{naira(q.data!.stats.paid, 0)} paid" />
		<StatCard label="Discounts received" value={naira(q.data!.stats.discounts, 0)} tone="rose" hint="Off {naira(q.data!.stats.gross, 0)} gross" />
	</div>

	<div class="mb-5">
		<Tabs
			bind:value={tab}
			tabs={[
				{ id: 'overview', label: 'Profile' },
				{ id: 'team', label: 'Dashboard users', count: q.data!.users.length },
				{ id: 'practitioners', label: 'Doctors & nurses', count: q.data!.practitioners.filter((p) => p.active).length },
				{ id: 'discounts', label: 'Discounts', count: q.data!.rules.filter((r) => r.active).length },
				...(lab ? [{ id: 'orders', label: 'Requests', count: orders.data?.length ?? 0 }, { id: 'billing', label: 'Invoices', count: invoices.data?.length ?? 0 }] : [])
			]}
		/>
	</div>

	{#if tab === 'overview'}
		<div class="grid gap-6 lg:grid-cols-3">
			<div class="card card-pad lg:col-span-2">
				<p class="section-title flex items-center gap-2"><ShieldCheck size={18} class="text-brand-500" /> Registration & compliance</p>
				<dl class="mt-4 grid gap-4 text-sm sm:grid-cols-2">
					<div><dt class="text-xs text-slate-500">Registration body</dt><dd class="font-semibold">{c.registrationBody}</dd></div>
					<div><dt class="text-xs text-slate-500">Registration number</dt><dd class="mono font-semibold">{c.registrationNumber}</dd></div>
					<div><dt class="text-xs text-slate-500">Registration expiry</dt><dd class="font-semibold">{c.registrationExpiry ? date(c.registrationExpiry) : '—'}</dd></div>
					<div><dt class="text-xs text-slate-500">CAC number</dt><dd class="mono font-semibold">{c.cacNumber ?? '—'}</dd></div>
					<div><dt class="text-xs text-slate-500">Medical director</dt><dd class="font-semibold">{c.medicalDirector}</dd></div>
					<div><dt class="text-xs text-slate-500">MDCN licence</dt><dd class="mono font-semibold">{c.medicalDirectorLicense}</dd></div>
					<div><dt class="text-xs text-slate-500">Ownership</dt><dd class="font-semibold">{c.ownership ?? '—'}</dd></div>
					<div><dt class="text-xs text-slate-500">Bed capacity</dt><dd class="font-semibold">{c.bedCapacity ?? '—'}</dd></div>
				</dl>
			</div>
			<div class="card card-pad space-y-3 text-sm">
				<p class="section-title">Contact & partnership</p>
				<p class="flex gap-2"><MapPin size={16} class="mt-0.5 shrink-0 text-slate-400" />{c.address}{c.lga ? `, ${c.lga}` : ''}, {c.state}</p>
				<p class="flex gap-2"><Phone size={16} class="text-slate-400" />{c.phone}{c.whatsapp ? ` · WhatsApp ${c.whatsapp}` : ''}</p>
				<p class="flex gap-2"><Mail size={16} class="text-slate-400" />{c.email}</p>
				<p class="text-slate-600">Contact: <b>{c.contactPerson}</b>{c.contactPersonRole ? ` (${c.contactPersonRole})` : ''}</p>
				<hr class="border-slate-100" />
				<p>Tier: <b>{CLINIC_TIERS[c.tier]}</b></p>
				<p>Billing: <b>{BILLING_MODES[c.billingMode]}</b></p>
				{#if c.approvedAt}<p class="text-xs text-slate-500">Partner since {date(c.approvedAt)}</p>{/if}
			</div>
		</div>
	{:else if tab === 'team'}
		<div class="card">
			<div class="flex items-center justify-between p-5 pb-3">
				<p class="section-title">Dashboard users</p>
				<button class={['btn btn-primary btn-sm', !canEdit && 'hidden']} onclick={() => (userOpen = true)}><UserPlus size={14} /> Add user</button>
			</div>
			<div class="overflow-x-auto"><table class="table">
				<thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last sign-in</th></tr></thead>
				<tbody>
					{#each q.data!.users as u (u._id)}
						<tr><td class="font-semibold">{u.name}</td><td>{u.email}</td><td>{ROLES[u.role]}</td><td><Badge tone={u.status === 'active' ? 'emerald' : 'rose'} dot>{u.status}</Badge></td><td class="text-slate-500">{u.lastLoginAt ? ago(u.lastLoginAt) : 'Never'}</td></tr>
					{/each}
				</tbody>
			</table></div>
		</div>
	{:else if tab === 'practitioners'}
		<PractitionerManager clinicId={lab ? clinicId : undefined} />
	{:else if tab === 'discounts'}
		<DiscountManager clinicId={lab ? clinicId : undefined} editable={lab} />
	{:else if tab === 'orders'}
		<OrdersTable rows={orders.data ?? []} loading={orders.isLoading} base="/lab/orders" showClinic={false} />
	{:else if tab === 'billing'}
		<InvoicesTable rows={invoices.data ?? []} loading={invoices.isLoading} orderBase="/lab/orders" showClinic={false} />
	{/if}
{/if}

<Modal bind:open={editOpen} title="Edit clinic profile" size="xl">
	<ClinicForm bind:value={edit} mode="edit" {busy} onsubmit={saveEdit} />
</Modal>

<Modal bind:open={userOpen} title="Add dashboard user" subtitle="A temporary password is generated; the user sets their own at first sign-in." size="sm">
	<form id="add-user" class="space-y-3" onsubmit={addUser}>
		<Field label="Full name" required><input class="input" bind:value={nu.name} required /></Field>
		<Field label="Email" required><input class="input" type="email" bind:value={nu.email} required /></Field>
		<Field label="Phone / WhatsApp"><input class="input" bind:value={nu.phone} /></Field>
		<Field label="Role">
			<select class="input select" bind:value={nu.role}><option value="clinic_staff">{ROLES.clinic_staff}</option><option value="clinic_admin">{ROLES.clinic_admin}</option></select>
		</Field>
		<label class="flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={nu.sendCredentials} /> Send login details by email & WhatsApp</label>
	</form>
	{#snippet footer()}
		<button class="btn btn-outline" type="button" onclick={() => (userOpen = false)}>Cancel</button>
		<button class="btn btn-primary" form="add-user" disabled={busy}>Create user</button>
	{/snippet}
</Modal>

<CredentialsModal bind:open={credOpen} account={creds} name={credName} title="Clinic user created" />
