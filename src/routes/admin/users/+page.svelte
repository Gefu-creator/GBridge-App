<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { KeyRound, LockOpen, Pencil, ShieldCheck, ShieldOff, UserPlus } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { CERTIFIER_ROLES, COUNCILS, LAB_ROLES, ROLES, type Role } from '#convex/lib/constants.ts';
	import { ago } from '#lib/utils/format.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import CredentialsModal from '#lib/components/domain/CredentialsModal.svelte';
	import { useViewer } from '#lib/viewer.svelte.ts';

	const client = useConvexClient();
	const viewer = useViewer();
	const isSuper = $derived(viewer().role === 'super_admin');
	let scope = $state<'lab' | 'clinic' | 'patient'>('lab');
	let term = $state('');
	const q = useQuery(api.admin.users, () => withToken({ scope }));
	const rows = $derived((q.data ?? []).filter((u) => !term || `${u.name} ${u.email} ${u.clinicName ?? ''}`.toLowerCase().includes(term.toLowerCase())));

	const blank = () => ({ name: '', email: '', phone: '', role: 'lab_scientist' as Role, title: '', council: 'MLSCN', licenseNo: '', sendCredentials: true });
	let createOpen = $state(false);
	let nf = $state(blank());
	let editing = $state<{ id: string; name: string; role: Role; status: 'active' | 'suspended'; title: string; council: string; licenseNo: string } | null>(null);
	let busy = $state(false);
	let creds = $state<{ email: string; password: string } | null>(null);
	let credOpen = $state(false);
	let credName = $state('');

	async function create(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			const res = await client.mutation(api.admin.createStaff, { token: tok(), ...nf, phone: nf.phone || undefined, title: nf.title || undefined, council: nf.council || undefined, licenseNo: nf.licenseNo || undefined });
			creds = { email: res.email, password: res.password };
			credName = nf.name;
			createOpen = false;
			credOpen = true;
			nf = blank();
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	async function saveEdit(e: SubmitEvent) {
		e.preventDefault();
		if (!editing) return;
		busy = true;
		try {
			await client.mutation(api.admin.updateUser, { token: tok(), id: editing.id as Id<'users'>, role: scope === 'lab' ? editing.role : undefined, status: editing.status, title: editing.title || undefined, council: editing.council || undefined, licenseNo: editing.licenseNo || undefined });
			toast.success('User updated');
			editing = null;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	async function resetTwoFactor(u: { _id: string; name: string }) {
		if (!confirm(`Turn off two-step sign-in for ${u.name}? Use this only after confirming their identity (for example, a lost phone). They will be signed out everywhere and emailed.`)) return;
		try {
			await client.mutation(api.admin.resetTwoFactor, { token: tok(), id: u._id as Id<'users'> });
			toast.success('Two-step sign-in reset', `${u.name} can sign in with their password and set it up again.`);
		} catch (err) {
			toast.error(err);
		}
	}
	async function unlock(u: { _id: string; name: string }) {
		try {
			await client.mutation(api.admin.unlockUser, { token: tok(), id: u._id as Id<'users'> });
			toast.success('Account unlocked', `${u.name} can try signing in again.`);
		} catch (err) {
			toast.error(err);
		}
	}
	async function reset(u: { _id: string; name: string }) {
		if (!confirm(`Reset the password for ${u.name}? A new temporary password will be generated and sent to them.`)) return;
		try {
			const res = await client.mutation(api.admin.resetPassword, { token: tok(), id: u._id as Id<'users'>, send: true });
			creds = res;
			credName = u.name;
			credOpen = true;
		} catch (err) {
			toast.error(err);
		}
	}
</script>

<svelte:head><title>Users & roles · GBridge Admin</title></svelte:head>

<PageHeader eyebrow="Admin console" title="Users & roles" subtitle="Lab staff, clinic users and patient portal accounts. Certifying staff need a council licence number.">
	{#snippet actions()}<button class="btn btn-primary" onclick={() => (createOpen = true)}><UserPlus size={16} /> Add staff</button>{/snippet}
</PageHeader>

<div class="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
	<Tabs bind:value={scope} tabs={[{ id: 'lab', label: 'Lab staff' }, { id: 'clinic', label: 'Clinic users' }, { id: 'patient', label: 'Patients' }]} />
	<SearchInput bind:value={term} placeholder="Search users…" class="md:w-72" />
</div>

<div class="card overflow-x-auto">
	{#if q.isLoading}
		<Loading rows={6} />
	{:else}
		<table class="table">
			<thead><tr><th>User</th><th>Role</th>{#if scope === 'lab'}<th>Licence</th>{:else if scope === 'clinic'}<th>Clinic</th>{/if}<th>Status</th><th>Last sign-in</th><th></th></tr></thead>
			<tbody>
				{#each rows as u (u._id)}
					<tr>
						<td><div class="flex items-center gap-3"><Avatar name={u.name} size="sm" /><div><p class="font-semibold">{u.name}</p><p class="text-xs text-slate-500">{u.email}</p></div></div></td>
						<td><p>{ROLES[u.role]}</p>{#if u.title}<p class="text-xs text-slate-500">{u.title}</p>{/if}</td>
						{#if scope === 'lab'}<td class="mono text-xs">{u.licenseNo ? `${u.council ?? ''} ${u.licenseNo}` : '—'}</td>{:else if scope === 'clinic'}<td>{u.clinicName ?? '—'}</td>{/if}
						<td><Badge tone={u.status === 'active' ? 'emerald' : 'rose'} dot>{u.status}</Badge>{#if u.mustChangePassword}<Badge tone="amber" class="ml-1">temp password</Badge>{/if}{#if u.lockedUntil}<Badge tone="rose" class="ml-1">locked</Badge>{/if}{#if u.totpEnabled}<span class="ml-1 inline-flex align-middle text-emerald-600" title="Two-step sign-in on"><ShieldCheck size={15} /></span>{/if}</td>
						<td class="text-slate-500">{u.lastLoginAt ? ago(u.lastLoginAt) : 'Never'}</td>
						<td class="text-right whitespace-nowrap">
							<button class="btn btn-ghost btn-sm" onclick={() => (editing = { id: u._id, name: u.name, role: u.role, status: u.status, title: u.title ?? '', council: u.council ?? '', licenseNo: u.licenseNo ?? '' })}><Pencil size={14} /></button>
							{#if u.lockedUntil}<button class="btn btn-ghost btn-sm" onclick={() => unlock(u)}><LockOpen size={14} /> Unlock</button>{/if}
							<button class="btn btn-ghost btn-sm" onclick={() => reset(u)}><KeyRound size={14} /> Reset</button>
							{#if isSuper && u.totpEnabled && u._id !== viewer()._id}<button class="btn btn-ghost btn-sm text-rose-600" onclick={() => resetTwoFactor(u)} title="Turn off two-step sign-in"><ShieldOff size={14} /> 2FA</button>{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>

<Modal bind:open={createOpen} title="Add lab staff" subtitle="Login details are generated and shared securely." size="md">
	<form id="staff-form" class="grid gap-4 sm:grid-cols-2" onsubmit={create}>
		<Field label="Full name" required><input class="input" bind:value={nf.name} required /></Field>
		<Field label="Email" required><input class="input" type="email" bind:value={nf.email} required /></Field>
		<Field label="Phone / WhatsApp"><input class="input" bind:value={nf.phone} /></Field>
		<Field label="Role" required><select class="input select" bind:value={nf.role}>{#each LAB_ROLES as r (r)}<option value={r}>{ROLES[r]}</option>{/each}</select></Field>
		<Field label="Professional title"><input class="input" bind:value={nf.title} placeholder="e.g. Chief Medical Laboratory Scientist" /></Field>
		<Field label="Regulatory council"><select class="input select" bind:value={nf.council}><option value="">—</option>{#each Object.keys(COUNCILS) as c (c)}<option>{c}</option>{/each}</select></Field>
		<Field label="Licence number" required={CERTIFIER_ROLES.includes(nf.role)} hint="Required to certify reports"><input class="input mono" bind:value={nf.licenseNo} required={CERTIFIER_ROLES.includes(nf.role)} /></Field>
		<label class="mt-7 flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={nf.sendCredentials} /> Send login by email & WhatsApp</label>
	</form>
	{#snippet footer()}
		<button class="btn btn-outline" type="button" onclick={() => (createOpen = false)}>Cancel</button>
		<button class="btn btn-primary" form="staff-form" disabled={busy}>Create account</button>
	{/snippet}
</Modal>

<Modal open={!!editing} onclose={() => (editing = null)} title="Edit {editing?.name ?? ''}" size="md">
	{#if editing}
		<form id="edit-user" class="grid gap-4 sm:grid-cols-2" onsubmit={saveEdit}>
			{#if scope === 'lab'}<Field label="Role"><select class="input select" bind:value={editing.role}>{#each LAB_ROLES as r (r)}<option value={r}>{ROLES[r]}</option>{/each}</select></Field>{/if}
			<Field label="Status"><select class="input select" bind:value={editing.status}><option value="active">Active</option><option value="suspended">Suspended</option></select></Field>
			{#if scope === 'lab'}
				<Field label="Title"><input class="input" bind:value={editing.title} /></Field>
				<Field label="Council"><select class="input select" bind:value={editing.council}><option value="">—</option>{#each Object.keys(COUNCILS) as c (c)}<option>{c}</option>{/each}</select></Field>
				<Field label="Licence number"><input class="input mono" bind:value={editing.licenseNo} /></Field>
			{/if}
		</form>
	{/if}
	{#snippet footer()}
		<button class="btn btn-outline" type="button" onclick={() => (editing = null)}>Cancel</button>
		<button class="btn btn-primary" form="edit-user" disabled={busy}>Save</button>
	{/snippet}
</Modal>

<CredentialsModal bind:open={credOpen} account={creds} name={credName} />
