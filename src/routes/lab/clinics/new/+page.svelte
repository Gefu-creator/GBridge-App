<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { api } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { blankClinic, clinicCore } from '#lib/forms.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import ClinicForm from '#lib/components/domain/ClinicForm.svelte';
	import CredentialsModal from '#lib/components/domain/CredentialsModal.svelte';

	const client = useConvexClient();
	let form = $state(blankClinic());
	let busy = $state(false);
	let creds = $state<{ email: string; password: string } | null>(null);
	let credOpen = $state(false);
	let newId = $state('');

	async function submit() {
		busy = true;
		try {
			const res = await client.mutation(api.clinics.onboard, {
				token: tok(),
				...clinicCore(form),
				billingMode: form.billingMode,
				tier: form.tier,
				notes: form.notes || undefined,
				adminName: form.adminName,
				adminEmail: form.adminEmail,
				adminPhone: form.adminPhone || undefined,
				defaultDiscountType: form.defaultDiscountValue ? form.defaultDiscountType : undefined,
				defaultDiscountValue: form.defaultDiscountValue ? Number(form.defaultDiscountValue) : undefined,
				sendCredentials: form.sendCredentials
			});
			toast.success('Clinic onboarded', `Partner ID ${res.code}`);
			newId = res.clinicId;
			creds = { email: res.email, password: res.password };
			credOpen = true;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	$effect(() => {
		if (newId && !credOpen) goto(`/lab/clinics/${newId}`);
	});
</script>

<svelte:head><title>Onboard clinic · GBridge Lab</title></svelte:head>

<PageHeader back="/lab/clinics" eyebrow="Partnerships" title="Onboard a partner clinic" subtitle="Capture formal registration with the hospital council, set the partner discount and issue dashboard login details." />
<div class="card card-pad max-w-5xl"><ClinicForm bind:value={form} mode="onboard" {busy} onsubmit={submit} /></div>

<CredentialsModal bind:open={credOpen} account={creds} name={form.adminName} phone={form.adminPhone || form.whatsapp || form.phone} title="Clinic dashboard login created" />
