<script lang="ts">
	import type { Snippet } from 'svelte';
	let { label, required = false, hint, class: cls = '', children }: { label: string; required?: boolean; hint?: string; class?: string; children: Snippet } = $props();
</script>

<label class="block {cls}">
	<span class="label">{label}{#if required}<span class="text-rose-500"> *</span>{/if}</span>
	{@render children()}
	{#if hint}<span class="hint block">{hint}</span>{/if}
</label>
