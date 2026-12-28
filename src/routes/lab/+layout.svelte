<script lang="ts">
	import type { Snippet } from 'svelte';
	import { LAB_NAV } from '#lib/nav.ts';
	import { LAB_ROLES } from '#convex/lib/constants.ts';
	import AppShell from '#lib/components/layout/AppShell.svelte';
	let { children }: { children: Snippet } = $props();
</script>

<AppShell nav={LAB_NAV} allowed={LAB_ROLES} portal="lab">{@render children()}</AppShell>
