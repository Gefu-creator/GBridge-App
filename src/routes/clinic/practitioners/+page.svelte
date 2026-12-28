<script lang="ts">
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import PractitionerManager from '#lib/components/domain/PractitionerManager.svelte';
</script>

<svelte:head><title>Doctors & nurses · GBridge Clinic</title></svelte:head>

<PageHeader eyebrow="Clinic team" title="Doctors & nurses" subtitle="Pre-register your requesting practitioners with their council licence so they can be selected on every test request." />
<PractitionerManager />
