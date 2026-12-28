<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { api } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { blankPatient, compact } from '#lib/forms.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import PatientFields from '#lib/components/domain/PatientFields.svelte';
	import CredentialsModal from '#lib/components/domain/CredentialsModal.svelte';

	const client = useConvexClient();
	let form = $state(blankPatient());
	let portal = $state(true);
	let busy = $state(false);
	let creds = $state<{ email: string; password: string } | null>(null);
	let credOpen = $state(false);
	let newId = $state('');

	async function submit(e: SubmitEvent, refer: boolean) {
		e.preventDefault();
		busy = true;
		try {
			const res = await client.mutation(api.patients.create, { token: tok(), ...compact(form), source: 'partner', createPortalAccount: portal && !!form.email });
			toast.success('Patient registered', `GBridge ID ${res.patientNo}`);
			newId = refer ? `/clinic/requests/new?patient=${res.id}` : `/clinic/patients/${res.id}`;
			if (res.account?.password) {
				creds = { email: res.account.email, password: res.account.password };
				credOpen = true;
			} else goto(newId);
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	let refer = false;
	$effect(() => {
		if (creds && !credOpen && newId) goto(newId);
	});
</script>

<svelte:head><title>Register patient · GBridge Clinic</title></svelte:head>

<PageHeader back="/clinic/patients" eyebrow="Records" title="Register a patient" subtitle="Results will be sent to the WhatsApp number and email you provide here." />
<form class="card card-pad max-w-5xl" onsubmit={(e) => submit(e, refer)}>
	<PatientFields bind:value={form} />
	<label class="mt-6 flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm">
		<input type="checkbox" class="mt-1" bind:checked={portal} />
		<span><b>Create a patient portal login</b><span class="block text-xs text-slate-500">Lets the patient view reports and pay invoices online. Requires an email.</span></span>
	</label>
	<div class="mt-6 flex justify-end gap-2">
		<button class="btn btn-outline" disabled={busy} onclick={() => (refer = false)}>Save patient</button>
		<button class="btn btn-primary" disabled={busy} onclick={() => (refer = true)}>Save & refer for tests</button>
	</div>
</form>
<CredentialsModal bind:open={credOpen} account={creds} name={form.firstName || 'there'} phone={form.whatsapp || form.phone} title="Patient portal login created" />
