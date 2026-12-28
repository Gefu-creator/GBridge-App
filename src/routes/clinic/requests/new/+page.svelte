<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { page } from '$app/state';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import OrderForm from '#lib/components/domain/OrderForm.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';

	const pid = page.url.searchParams.get('patient');
	const pq = useQuery(api.patients.get, () => (pid ? { token: tok(), id: pid as Id<'patients'> } : 'skip'));
	const initial = $derived(
		pq.data?.patient
			? { _id: pq.data.patient._id, name: pq.data.patient.name, patientNo: pq.data.patient.patientNo, phone: pq.data.patient.phone, gender: pq.data.patient.gender, dob: pq.data.patient.dob, email: pq.data.patient.email, whatsapp: pq.data.patient.whatsapp, clinicId: pq.data.patient.clinicId, source: pq.data.patient.source }
			: null
	);
</script>

<svelte:head><title>Refer a patient · GBridge Clinic</title></svelte:head>

<PageHeader back="/clinic/requests" eyebrow="Referrals" title="Refer a patient for tests" subtitle="Select the patient, the requesting doctor or nurse and the tests. Your partner discount is applied automatically." />
{#if pid && pq.isLoading}<Loading />{:else}<OrderForm mode="clinic" initialPatient={initial} defaultSource="partner" />{/if}
