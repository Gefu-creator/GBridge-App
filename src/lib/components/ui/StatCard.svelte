<script lang="ts">
	import type { Component } from 'svelte';
	import { ArrowRight } from '@lucide/svelte';
	import { emojiFor } from '#lib/emoji.ts';
	import Glyph from './Glyph.svelte';
	import { infoFor } from '#lib/hints.ts';
	import Tooltip from './Tooltip.svelte';

	type Tone = 'brand' | 'orange' | 'rose' | 'green' | 'emerald' | 'amber' | 'teal' | 'cyan' | 'sky';
	let {
		label,
		value,
		icon: Icon,
		emoji,
		tone = 'brand',
		hint,
		info,
		href
	}: {
		label: string;
		value: string | number;
		icon?: Component<any>;
		emoji?: string;
		tone?: Tone;
		/** A small line under the figure. */
		hint?: string;
		/** The ⓘ guide; defaults to the shared glossary in lib/hints.ts. Pass '' to hide it. */
		info?: string;
		href?: string;
	} = $props();

	const glyph = $derived(emoji ?? emojiFor(label));
	const guide = $derived(info ?? infoFor(label));
	const tones: Record<Tone, string> = {
		brand: 'bg-brand-50 text-brand-600 ring-brand-100',
		orange: 'bg-orange-50 text-orange-500 ring-orange-100',
		rose: 'bg-rose-50 text-rose-500 ring-rose-100',
		green: 'bg-green-50 text-green-600 ring-green-100',
		emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
		amber: 'bg-amber-50 text-amber-600 ring-amber-100',
		teal: 'bg-teal-50 text-teal-600 ring-teal-100',
		cyan: 'bg-cyan-50 text-cyan-600 ring-cyan-100',
		sky: 'bg-sky-50 text-sky-600 ring-sky-100'
	};
</script>

<!-- The ⓘ sits outside the link so the markup stays valid (no button inside an <a>). -->
<div class="relative min-w-0">
	<svelte:element this={href ? 'a' : 'div'} {href} class="card card-hover group flex h-full items-center gap-4 p-5 {guide ? 'pr-9' : ''}">
		{#if glyph}
			<Glyph emoji={glyph} {tone} />
		{:else if Icon}
			<span class="grid size-12 shrink-0 place-items-center rounded-full ring-8 {tones[tone]}"><Icon size={20} /></span>
		{/if}
		<div class="min-w-0 flex-1">
			<p class="text-xs font-medium text-slate-500">{label}</p>
			<p class="mt-0.5 truncate text-2xl font-extrabold text-slate-900">{value}</p>
			{#if hint}<p class="truncate text-[11px] text-slate-400">{hint}</p>{/if}
		</div>
		{#if href}<ArrowRight size={18} class="text-emerald-500 transition group-hover:translate-x-1" />{/if}
	</svelte:element>
	{#if guide}<Tooltip text={guide} label="About {label}" class="absolute top-2.5 right-2.5" />{/if}
</div>
