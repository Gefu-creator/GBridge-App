<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Pencil, UserPlus, Users } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { ROLES, COUNCILS, SPECIALTIES, type Role } from '#convex/lib/constants.ts';
	import { HOSPITAL_DEPARTMENTS, HOSPITAL_ROLE_LIST, SHIFT_TYPES } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import CredentialsModal from '#lib/components/domain/CredentialsModal.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const isAdmin = $derived(['super_admin', 'hospital_admin'].includes(viewer().role));
	const q = useQuery(api.hospital.common.directory, () => withToken());
	let term = $state('');
	let role = $state('');
	const rows = $derived((q.data ?? []).filter((u) => (!role || u.role === role) && (!term || `${u.name} ${u.email} ${u.department ?? ''}`.toLowerCase().includes(term.toLowerCase()))));
	const count = (r: string) => (q.data ?? []).filter((u) => u.role === r && u.status === 'active').length;

	const blank = () => ({ name: '', email: '', phone: '', role: 'doctor', department: HOSPITAL_DEPARTMENTS[0], title: '', council: 'MDCN', licenseNo: '', specialty: '', sendCredentials: true });
	let form = $state(blank());
	let open = $state(false);
	let busy = $state(false);
	let creds = $state<{ email: string; password: string } | null>(null);
	let credsOpen = $state(false);
	let credsName = $state('');
	const clinical = $derived(['doctor', 'nurse', 'pharmacist'].includes(form.role));
	$effect(() => {
		form.council = form.role === 'nurse' ? 'NMCN' : form.role === 'pharmacist' ? 'PCN' : 'MDCN';
	});
	async function create(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			const res = await client.mutation(api.hospital.common.createStaff, { token: tok(), name: form.name, email: form.email, phone: form.phone || undefined, role: form.role, department: form.department, title: form.title || undefined, council: clinical ? form.council : undefined, licenseNo: clinical ? form.licenseNo : undefined, specialty: form.specialty || undefined, sendCredentials: form.sendCredentials });
			credsName = form.name;
			creds = res;
			open = false;
			credsOpen = true;
			form = blank();
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}

	type Row = NonNullable<typeof q.data>[number];
	let editing = $state<Row | null>(null);
	let ed = $state({ department: '', title: '', specialty: '' });
	async function saveEdit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await client.mutation(api.hospital.common.updateStaff, { token: tok(), id: editing!._id, department: ed.department, title: ed.title || undefined, specialty: ed.specialty || undefined });
			toast.success('Staff updated');
			editing = null;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	const unlock = (id: Id<'users'>, name: string) =>
		client.mutation(api.hospital.common.unlockStaff, { token: tok(), id }).then(() => toast.success(`${name} can try signing in again`)).catch((e) => toast.error(e));
	const setStatus = (id: Id<'users'>, status: 'active' | 'suspended') =>
		client.mutation(api.hospital.common.updateStaff, { token: tok(), id, status }).then(() => toast.success(status === 'active' ? 'Account re-activated' : 'Account suspended')).catch((e) => toast.error(e));
</script>

<svelte:head><title>Staff · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Org Mgt" title="Staff & roles" subtitle="Hospital accounts, departments, licences and who is on duty right now.">
	{#snippet actions()}{#if isAdmin}<button class="btn btn-primary" onclick={() => (open = true)}><UserPlus size={16} /> Add staff</button>{/if}{/snippet}
</PageHeader>

<div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
	<StatCard label="Doctors" value={count('doctor')} icon={Users} tone="brand" />
	<StatCard label="Nurses" value={count('nurse')} icon={Users} tone="violet" />
	<StatCard label="Pharmacists" value={count('pharmacist')} icon={Users} tone="emerald" />
	<StatCard label="On duty now" value={(q.data ?? []).filter((u) => u.onDuty).length} icon={Users} tone="amber" href="/hospital/shifts" />
</div>

<div class="card">
	<div class="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
		<select class="input select w-56" bind:value={role}><option value="">All roles</option>{#each HOSPITAL_ROLE_LIST as r (r)}<option value={r}>{ROLES[r]}</option>{/each}</select>
		<SearchInput bind:value={term} placeholder="Search name, email or department" class="ml-auto w-full sm:w-72" />
	</div>
	{#if q.isLoading}<Loading rows={6} />{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Staff</th><th>Role</th><th>Department</th><th>Licence</th><th>Security</th><th>Status</th>{#if isAdmin}<th></th>{/if}</tr></thead>
				<tbody>
					{#each rows as u (u._id)}
						<tr class={[u.status !== 'active' && 'opacity-60']}>
							<td><div class="flex items-center gap-3"><Avatar name={u.name} size="sm" /><div><p class="font-semibold">{u.name}</p><p class="text-[11px] text-slate-500">{u.email}{u.phone ? ` · ${u.phone}` : ''}</p></div></div></td>
							<td class="text-sm">{ROLES[u.role as Role]}{#if u.title}<p class="text-[11px] text-slate-400">{u.title}</p>{/if}</td>
							<td class="text-sm">{u.department ?? '—'}{#if u.specialty}<p class="text-[11px] text-slate-400">{u.specialty}</p>{/if}</td>
							<td class="mono text-xs">{u.licenseNo ? `${u.council ?? ''} ${u.licenseNo}` : '—'}</td>
							<td>{#if u.totpEnabled}<Badge tone="emerald">2FA on</Badge>{:else}<Badge tone="slate">Password only</Badge>{/if}{#if u.lockedUntil}<Badge tone="rose" class="ml-1">Locked</Badge>{/if}</td>
							<td>
								<Badge tone={u.status === 'active' ? 'emerald' : 'rose'}>{u.status}</Badge>
								{#if u.onDuty}<Badge tone="amber" dot>On duty · {SHIFT_TYPES[u.onDuty].label}</Badge>{/if}
							</td>
							{#if isAdmin}
								<td class="text-right whitespace-nowrap">
									<button class="btn btn-ghost p-2" aria-label="Edit" onclick={() => { editing = u; ed = { department: u.department ?? HOSPITAL_DEPARTMENTS[0], title: u.title ?? '', specialty: u.specialty ?? '' }; }}><Pencil size={15} /></button>
									{#if u.lockedUntil}<button class="btn btn-ghost btn-sm" onclick={() => unlock(u._id, u.name)}>Unlock</button>{/if}
									{#if u._id !== viewer()._id}
										{#if u.status === 'active'}<button class="btn btn-ghost btn-sm text-rose-600" onclick={() => confirm(`Suspend ${u.name}? They will be signed out.`) && setStatus(u._id, 'suspended')}>Suspend</button>
										{:else}<button class="btn btn-ghost btn-sm" onclick={() => setStatus(u._id, 'active')}>Re-activate</button>{/if}
									{/if}
								</td>
							{/if}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<Modal bind:open title="Add staff member" subtitle="Creates a sign-in with a temporary password they must change." size="lg">
	<form id="staff" class="grid gap-4 sm:grid-cols-2" onsubmit={create}>
		<Field label="Full name" required><input class="input" bind:value={form.name} required /></Field>
		<Field label="Work email" required><input class="input" type="email" bind:value={form.email} required /></Field>
		<Field label="Phone"><input class="input" bind:value={form.phone} /></Field>
		<Field label="Role" required><select class="input select" bind:value={form.role}>{#each HOSPITAL_ROLE_LIST as r (r)}<option value={r}>{ROLES[r]}</option>{/each}</select></Field>
		<Field label="Department" required><select class="input select" bind:value={form.department}>{#each HOSPITAL_DEPARTMENTS as d (d)}<option>{d}</option>{/each}</select></Field>
		<Field label="Job title"><input class="input" bind:value={form.title} placeholder="e.g. Senior Registrar" /></Field>
		{#if clinical}
			<Field label="Regulatory council" required><select class="input select" bind:value={form.council}>{#each Object.entries(COUNCILS) as [k, l] (k)}<option value={k}>{typeof l === 'string' ? l : k}</option>{/each}</select></Field>
			<Field label="Practising licence no." required><input class="input" bind:value={form.licenseNo} required /></Field>
		{/if}
		{#if form.role === 'doctor'}<Field label="Specialty"><select class="input select" bind:value={form.specialty}><option value="">General practice</option>{#each SPECIALTIES as s (s)}<option>{s}</option>{/each}</select></Field>{/if}
		<label class="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" bind:checked={form.sendCredentials} /> Email the sign-in details to them</label>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button><button class="btn btn-primary" form="staff" disabled={busy}>Create account</button>{/snippet}
</Modal>

<Modal open={!!editing} onclose={() => (editing = null)} title="Edit {editing?.name ?? ''}" size="sm">
	<form id="ed" class="space-y-4" onsubmit={saveEdit}>
		<Field label="Department"><select class="input select" bind:value={ed.department}>{#each HOSPITAL_DEPARTMENTS as d (d)}<option>{d}</option>{/each}</select></Field>
		<Field label="Job title"><input class="input" bind:value={ed.title} /></Field>
		<Field label="Specialty"><input class="input" bind:value={ed.specialty} /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (editing = null)}>Cancel</button><button class="btn btn-primary" form="ed" disabled={busy}>Save</button>{/snippet}
</Modal>

<CredentialsModal bind:open={credsOpen} account={creds} name={credsName} />
