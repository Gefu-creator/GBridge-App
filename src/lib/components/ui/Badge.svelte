<script lang="ts">
	import type { Snippet } from 'svelte';
	import { TONES } from '#lib/utils/format.ts';
	let { tone = 'slate', dot = false, class: cls = '', children }: { tone?: string; dot?: boolean; class?: string; children: Snippet } = $props();
</script>

<span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ring-1 ring-inset {TONES[tone] ?? TONES.slate} {cls}">
	{#if dot}<span class="size-1.5 rounded-full bg-current"></span>{/if}
	{@render children()}
</span>
