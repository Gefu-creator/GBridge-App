<script lang="ts">
	import { page } from '$app/state';
	import PatientProfile from '#lib/components/domain/PatientProfile.svelte';
</script>

{#key page.params.id}<PatientProfile id={page.params.id} portal="clinic" back="/clinic/patients" />{/key}
