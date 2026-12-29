<script lang="ts">
	import type { Component } from 'svelte';
	import { ArrowRight } from '@lucide/svelte';
	import { emojiFor, TILE } from '#lib/emoji.ts';

	type Tone = 'brand' | 'orange' | 'rose' | 'green' | 'emerald' | 'amber' | 'teal' | 'cyan' | 'sky';
	let {
		label,
		value,
		icon: Icon,
		emoji,
		tone = 'brand',
		hint,
		href
	}: { label: string; value: string | number; icon?: Component<any>; emoji?: string; tone?: Tone; hint?: string; href?: string } = $props();

	const glyph = $derived(emoji ?? emojiFor(label));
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

<svelte:element this={href ? 'a' : 'div'} {href} class="card card-hover group flex items-center gap-4 p-5">
	{#if glyph}
		<span class="emoji-3d" style:--tile={TILE[tone]} aria-hidden="true"><span>{glyph}</span></span>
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
