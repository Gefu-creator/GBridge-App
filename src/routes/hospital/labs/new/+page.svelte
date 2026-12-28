<script lang="ts">
	import { goto } from '$app/navigation';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import LabRequestForm from '#lib/components/hospital/LabRequestForm.svelte';
</script>

<svelte:head><title>New test request · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Lab Management" title="Add a new lab test request" subtitle="For walk-in and visiting-doctor patients. In a consultation or on a ward, request from the visit or admission page." back="/hospital/labs" />
<div class="card card-pad max-w-3xl">
	<LabRequestForm oncancel={() => goto('/hospital/labs')} ondone={(id) => goto(`/hospital/labs/${id}`)} />
</div>
