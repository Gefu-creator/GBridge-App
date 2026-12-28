<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Pencil, Plus, Stethoscope } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { COUNCILS, PRACTITIONER_ROLES, SPECIALTIES } from '#convex/lib/constants.ts';
	import { compact } from '#lib/forms.ts';
	import Modal from '../ui/Modal.svelte';
	import Field from '../ui/Field.svelte';
	import Avatar from '../ui/Avatar.svelte';
	import Badge from '../ui/Badge.svelte';
	import EmptyState from '../ui/EmptyState.svelte';

	let { clinicId, editable = true }: { clinicId?: string; editable?: boolean } = $props();
	const client = useConvexClient();
	const list = useQuery(api.clinics.practitioners, () => ({ token: tok(), clinicId: clinicId as Id<'clinics'> | undefined, includeInactive: true }));

	const blank = () => ({ fullName: '', role: 'Medical Doctor', council: 'MDCN', licenseNo: '', specialty: '', phone: '', email: '' });
	let open = $state(false);
	let editId = $state<string | undefined>();
	let form = $state(blank());
	let busy = $state(false);

	function edit(p?: any) {
		editId = p?._id;
		form = p ? { fullName: p.fullName, role: p.role, council: p.council, licenseNo: p.licenseNo, specialty: p.specialty ?? '', phone: p.phone ?? '', email: p.email ?? '' } : blank();
		open = true;
	}
	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await client.mutation(api.clinics.savePractitioner, { token: tok(), clinicId: clinicId as Id<'clinics'> | undefined, id: editId as Id<'practitioners'> | undefined, ...compact(form) });
			toast.success(editId ? 'Practitioner updated' : 'Practitioner added');
			open = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	async function toggle(p: any) {
		try {
			await client.mutation(api.clinics.setPractitionerActive, { token: tok(), id: p._id, active: !p.active });
		} catch (e) {
			toast.error(e);
		}
	}
</script>

<div class="card overflow-hidden">
	<div class="flex items-center justify-between p-5">
		<div><h3 class="section-title">Doctors & nurses</h3><p class="text-xs text-slate-500">Pre-registered practitioners can be selected when sending test requests.</p></div>
		{#if editable}<button class="btn btn-solid btn-sm" onclick={() => edit()}><Plus size={14} /> Add practitioner</button>{/if}
	</div>
	{#if list.data?.length}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Practitioner</th><th>Designation</th><th>Council & licence</th><th>Contact</th><th>Status</th>{#if editable}<th></th>{/if}</tr></thead>
				<tbody>
					{#each list.data as p (p._id)}
						<tr class={p.active ? '' : 'opacity-50'}>
							<td><div class="flex items-center gap-3"><Avatar name={p.fullName} size="sm" /><span class="font-semibold">{p.fullName}</span></div></td>
							<td class="text-sm">{p.role}<span class="block text-[11px] text-slate-400">{p.specialty ?? ''}</span></td>
							<td class="text-sm"><span class="font-semibold">{p.council}</span> <span class="font-mono text-xs">{p.licenseNo}</span></td>
							<td class="text-xs text-slate-500">{p.phone ?? ''}<span class="block">{p.email ?? ''}</span></td>
							<td><Badge tone={p.active ? 'emerald' : 'slate'}>{p.active ? 'Active' : 'Inactive'}</Badge></td>
							{#if editable}
								<td class="text-right whitespace-nowrap">
									<button class="btn btn-ghost btn-sm" onclick={() => edit(p)}><Pencil size={13} /></button>
									<button class="btn btn-ghost btn-sm" onclick={() => toggle(p)}>{p.active ? 'Deactivate' : 'Activate'}</button>
								</td>
							{/if}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else}
		<EmptyState icon={Stethoscope} title="No practitioners yet" body="Add the doctors and nurses who request tests so their details auto-fill on every request." />
	{/if}
</div>

<Modal bind:open title={editId ? 'Edit practitioner' : 'Add practitioner'} subtitle="Licence details appear on every request and certified report." size="md">
	<form id="prac-form" class="grid gap-4 sm:grid-cols-2" onsubmit={save}>
		<Field label="Full name" required class="sm:col-span-2"><input class="input" bind:value={form.fullName} required placeholder="Dr. / Nurse …" /></Field>
		<Field label="Designation" required><select class="input" bind:value={form.role}>{#each PRACTITIONER_ROLES as r (r)}<option>{r}</option>{/each}</select></Field>
		<Field label="Specialty"><select class="input" bind:value={form.specialty}><option value="">—</option>{#each SPECIALTIES as s (s)}<option>{s}</option>{/each}</select></Field>
		<Field label="Regulatory council" required><select class="input" bind:value={form.council}>{#each Object.keys(COUNCILS) as k (k)}<option>{k}</option>{/each}</select></Field>
		<Field label="Licence / folio number" required><input class="input" bind:value={form.licenseNo} required /></Field>
		<Field label="Phone"><input class="input" type="tel" bind:value={form.phone} /></Field>
		<Field label="Email"><input class="input" type="email" bind:value={form.email} /></Field>
	</form>
	{#snippet footer()}
		<button class="btn btn-outline" onclick={() => (open = false)}>Cancel</button>
		<button class="btn btn-primary" form="prac-form" disabled={busy}>Save practitioner</button>
	{/snippet}
</Modal>
