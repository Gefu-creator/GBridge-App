<script lang="ts">
	import type { Snippet } from 'svelte';
	import { HOSPITAL_NAV } from '#lib/nav.ts';
	import { HOSPITAL_ACCESS } from '#convex/lib/hospital.ts';
	import type { Role } from '#convex/lib/constants.ts';
	import AppShell from '#lib/components/layout/AppShell.svelte';
	let { children }: { children: Snippet } = $props();
</script>

<AppShell nav={HOSPITAL_NAV} allowed={[...HOSPITAL_ACCESS] as Role[]} portal="hospital">{@render children()}</AppShell>
