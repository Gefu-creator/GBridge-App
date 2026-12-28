<script lang="ts">
	import type { Snippet } from 'svelte';
	import { PATIENT_NAV } from '#lib/nav.ts';
	import AppShell from '#lib/components/layout/AppShell.svelte';
	let { children }: { children: Snippet } = $props();
</script>

<AppShell nav={PATIENT_NAV} allowed={['patient']} portal="patient">{@render children()}</AppShell>
