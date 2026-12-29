<script lang="ts">
	import type { Snippet } from 'svelte';
	import Tooltip from './Tooltip.svelte';
	let {
		label,
		required = false,
		hint,
		info,
		class: cls = '',
		children
	}: { label: string; required?: boolean; hint?: string; /** ⓘ guide next to the label. */ info?: string; class?: string; children: Snippet } = $props();
</script>

<label class="block {cls}">
	<span class="label inline-flex items-center gap-1">{label}{#if required}<span class="text-rose-500"> *</span>{/if}{#if info}<Tooltip text={info} label="About {label}" />{/if}</span>
	{@render children()}
	{#if hint}<span class="hint block">{hint}</span>{/if}
</label>
