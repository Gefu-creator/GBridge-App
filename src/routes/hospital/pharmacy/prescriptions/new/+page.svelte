<script lang="ts">
	import { goto } from '$app/navigation';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import PrescriptionForm from '#lib/components/hospital/PrescriptionForm.svelte';
</script>

<svelte:head><title>New prescription · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Pharmacy" title="New Prescription" subtitle="For walk-in or follow-up patients without an open visit. Inside a visit, prescribe from the visit page instead." back="/hospital/pharmacy/prescriptions" />
<div class="card card-pad max-w-5xl">
	<PrescriptionForm oncancel={() => goto('/hospital/pharmacy/prescriptions')} ondone={(id) => goto(`/hospital/pharmacy/prescriptions?rx=${id}`)} />
</div>
