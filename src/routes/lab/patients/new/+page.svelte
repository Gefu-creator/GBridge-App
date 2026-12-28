<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { blankPatient, compact } from '#lib/forms.ts';
	import { SOURCES } from '#convex/lib/constants.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import PatientFields from '#lib/components/domain/PatientFields.svelte';
	import CredentialsModal from '#lib/components/domain/CredentialsModal.svelte';
	import Field from '#lib/components/ui/Field.svelte';

	const client = useConvexClient();
	const clinics = useQuery(api.clinics.options, () => ({ token: tok() }));
	let form = $state(blankPatient());
	let source = $state<'partner' | 'manual_referral' | 'walk_in'>('walk_in');
	let clinicId = $state('');
	let referringFacility = $state('');
	let portal = $state(true);
	let busy = $state(false);
	let creds = $state<{ email: string; password: string } | null>(null);
	let credOpen = $state(false);
	let newId = '';

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			const res = await client.mutation(api.patients.create, {
				token: tok(),
				...compact(form),
				source,
				clinicId: source === 'partner' && clinicId ? (clinicId as Id<'clinics'>) : undefined,
				referringFacility: source === 'manual_referral' ? referringFacility || undefined : undefined,
				createPortalAccount: portal && !!form.email
			});
			newId = res.id;
			toast.success('Patient registered', `GBridge ID ${res.patientNo}`);
			if (res.account?.password) {
				creds = { email: res.account.email, password: res.account.password };
				credOpen = true;
			} else goto(`/lab/patients/${res.id}`);
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	$effect(() => {
		if (creds && !credOpen && newId) goto(`/lab/patients/${newId}`);
	});
</script>

<svelte:head><title>Register patient · GBridge Lab</title></svelte:head>

<PageHeader back="/lab/patients" eyebrow="Records" title="Register patient" subtitle="Creates a permanent record with a unique GBridge patient ID." />

<form class="grid gap-6 xl:grid-cols-3" onsubmit={submit}>
	<div class="card card-pad xl:col-span-2"><PatientFields bind:value={form} /></div>
	<div class="card card-pad h-fit space-y-4">
		<p class="section-title">Referral</p>
		<Field label="Patient source" required>
			<select class="input select" bind:value={source}>{#each Object.entries(SOURCES).filter(([k]) => k !== 'hospital') as [k, l] (k)}<option value={k}>{l}</option>{/each}</select>
		</Field>
		{#if source === 'partner'}
			<Field label="Partner clinic" required>
				<select class="input select" bind:value={clinicId} required>
					<option value="">Select clinic…</option>
					{#each clinics.data ?? [] as c (c._id)}<option value={c._id}>{c.name} ({c.code})</option>{/each}
				</select>
			</Field>
		{:else if source === 'manual_referral'}
			<Field label="Referring facility (non-partner)" required><input class="input" bind:value={referringFacility} required /></Field>
		{/if}
		<label class="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm">
			<input type="checkbox" class="mt-1" bind:checked={portal} />
			<span><b>Create patient portal login</b><span class="block text-xs text-slate-500">Requires an email. Credentials are sent by email & WhatsApp.</span></span>
		</label>
		<button class="btn btn-primary w-full" disabled={busy}>Register patient</button>
	</div>
</form>

<CredentialsModal bind:open={credOpen} account={creds} name={form.firstName || 'there'} phone={form.whatsapp || form.phone} title="Patient portal login created" />
