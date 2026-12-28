<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ADMIN_NAV } from '#lib/nav.ts';
	import { ADMIN_ROLES } from '#convex/lib/constants.ts';
	import AppShell from '#lib/components/layout/AppShell.svelte';
	let { children }: { children: Snippet } = $props();
</script>

<AppShell nav={ADMIN_NAV} allowed={ADMIN_ROLES} portal="admin">{@render children()}</AppShell>
