<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import { emojiFor } from '#lib/emoji.ts';
	let {
		title,
		body,
		icon: Icon,
		emoji,
		children
	}: { title: string; body?: string; icon?: Component<any>; emoji?: string; children?: Snippet } = $props();
	const glyph = $derived(emoji ?? emojiFor(title) ?? (Icon ? undefined : '📭'));
</script>

<div class="group flex flex-col items-center justify-center px-6 py-14 text-center">
	{#if glyph}
		<span class="emoji-3d size-16! text-3xl!" aria-hidden="true"><span>{glyph}</span></span>
	{:else if Icon}
		<span class="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-emerald-50 to-brand-50 text-brand-500 ring-1 ring-brand-100"><Icon size={24} /></span>
	{/if}
	<p class="mt-4 font-bold text-slate-800">{title}</p>
	{#if body}<p class="mt-1 max-w-sm text-sm text-slate-500">{body}</p>{/if}
	{#if children}<div class="mt-5">{@render children()}</div>{/if}
</div>
