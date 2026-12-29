<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ArrowLeft } from '@lucide/svelte';
	import Tooltip from './Tooltip.svelte';
	let {
		title,
		subtitle,
		back,
		actions,
		eyebrow,
		info,
		infoLabel
	}: {
		title: string;
		subtitle?: string;
		back?: string;
		actions?: Snippet;
		eyebrow?: string;
		/** ⓘ guide to how this screen works. */
		info?: string;
		/** Screen-reader name of the ⓘ button, when the title is not a screen name (e.g. a greeting). */
		infoLabel?: string;
	} = $props();
</script>

<div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
	<div class="min-w-0">
		{#if back}
			<a href={back} class="mb-3 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 hover:border-brand-300 hover:text-brand-700"><ArrowLeft size={14} /> Back</a>
		{/if}
		{#if eyebrow}<p class="text-xs font-bold tracking-widest text-brand-600 uppercase">{eyebrow}</p>{/if}
		<div class="flex min-w-0 items-center gap-2">
			<h1 class="truncate text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[26px]">{title}</h1>
			{#if info}<Tooltip text={info} label={infoLabel ?? `How ${title} works`} size={16} />{/if}
		</div>
		{#if subtitle}<p class="mt-1 text-sm text-slate-500">{subtitle}</p>{/if}
	</div>
	{#if actions}<div class="flex flex-wrap items-center gap-2">{@render actions()}</div>{/if}
</div>
