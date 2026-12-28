<script lang="ts">
	import type { Snippet } from 'svelte';
	import { CLINIC_NAV } from '#lib/nav.ts';
	import { CLINIC_ROLES } from '#convex/lib/constants.ts';
	import AppShell from '#lib/components/layout/AppShell.svelte';
	let { children }: { children: Snippet } = $props();
</script>

<AppShell nav={CLINIC_NAV} allowed={CLINIC_ROLES} portal="clinic">{@render children()}</AppShell>
