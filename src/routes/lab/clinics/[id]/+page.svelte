<script lang="ts">
	import { page } from '$app/state';
	import ClinicWorkspace from '#lib/components/domain/ClinicWorkspace.svelte';
</script>

{#key page.params.id}<ClinicWorkspace id={page.params.id} portal="lab" back="/lab/clinics" />{/key}
