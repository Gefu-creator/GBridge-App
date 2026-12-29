<script lang="ts">
	import Glyph from './Glyph.svelte';
	import { testPrice, type CatalogDiscount } from '#convex/lib/pricing.ts';
	import { naira } from '#lib/utils/format.ts';

	/** A test's price as everyone should see it: the discounted figure, with the list price struck through. */
	let {
		test,
		size = 'sm',
		align = 'right',
		decimals = 0
	}: { test: { price: number } & CatalogDiscount; size?: 'sm' | 'md' | 'lg'; align?: 'left' | 'right'; decimals?: number } = $props();

	const p = $derived(testPrice(test));
	const big = { sm: 'text-sm font-bold', md: 'text-lg font-extrabold', lg: 'text-2xl font-extrabold' };
</script>

<span class="relative inline-flex flex-col whitespace-nowrap {align === 'right' ? 'items-end text-right' : 'items-start text-left'}">
	{#if p.off}
		<span class="flex items-center gap-1.5">
			<s class="text-[11px] font-medium text-slate-400">{naira(p.price, decimals)}</s>
			<span class="offer-badge" title={p.label}><Glyph emoji="🏷" bare plain /> {p.badge}</span>
		</span>
		<span class="{big[size]} text-emerald-600"><span class="sr-only">Now </span>{naira(p.net, decimals)}</span>
	{:else}
		<span class="{big[size]} text-slate-900">{naira(p.price, decimals)}</span>
	{/if}
</span>
