<script lang="ts">
	import Glyph from './Glyph.svelte';
	import { X } from '@lucide/svelte';
	import { fly } from 'svelte/transition';
	import { flip } from 'svelte/animate';
	import { toast, type ToastKind } from '#lib/stores/toast.svelte.ts';

	const emoji: Record<ToastKind, string> = { success: '✅', error: '⛔', info: '💬', warning: '⚠️' };
	const tone: Record<ToastKind, string> = { success: 'emerald', error: 'red', info: 'sky', warning: 'amber' };
	const bar: Record<ToastKind, string> = { success: 'bg-emerald-500', error: 'bg-rose-500', info: 'bg-sky-500', warning: 'bg-amber-500' };
	const edge: Record<ToastKind, string> = { success: 'border-l-emerald-500', error: 'border-l-rose-500', info: 'border-l-sky-500', warning: 'border-l-amber-500' };
	const polite = $derived(toast.items.filter((t) => t.kind !== 'error'));
	const urgent = $derived(toast.items.filter((t) => t.kind === 'error'));
</script>

{#snippet item(t: (typeof toast.items)[number])}
	<div
		class="toast-card pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-2xl border border-l-4 border-slate-200 bg-white p-4 pr-3 shadow-xl {edge[t.kind]}"
		onmouseenter={() => toast.pause(t.id)}
		onmouseleave={() => toast.resume(t.id)}
		onfocusin={() => toast.pause(t.id)}
		onfocusout={() => toast.resume(t.id)}
		role="group"
		aria-label="{t.kind} notification"
	>
		<Glyph emoji={emoji[t.kind]} tone={tone[t.kind]} size="sm" />
		<div class="min-w-0 flex-1">
			<p class="text-sm font-semibold text-slate-800">
				{t.title}{#if t.count > 1}<span class="ml-1.5 rounded-full bg-slate-100 px-1.5 text-[10px] font-bold text-slate-500">×{t.count}</span>{/if}
			</p>
			{#if t.body}<p class="mt-0.5 text-xs text-slate-500">{t.body}</p>{/if}
			{#if t.action}
				<button class="mt-2 text-xs font-bold text-brand-600 hover:underline" onclick={() => (t.action?.run(), toast.dismiss(t.id))}>{t.action.label}</button>
			{/if}
		</div>
		<button class="grid size-7 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600" onclick={() => toast.dismiss(t.id)} aria-label="Dismiss notification"><X size={15} /></button>
		{#key t.startedAt}
			<span class="toast-progress absolute bottom-0 left-0 h-0.5 {bar[t.kind]}" style:animation-duration="{t.remaining}ms" style:animation-play-state={t.paused ? 'paused' : 'running'}></span>
		{/key}
	</div>
{/snippet}

<!-- Two live regions: errors interrupt screen readers, everything else waits politely. -->
<div class="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex flex-col gap-2 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[380px]">
	<div role="alert" aria-live="assertive" class="flex flex-col gap-2">
		{#each urgent as t (t.id)}<div animate:flip={{ duration: 200 }} in:fly={{ x: 48, duration: 240 }} out:fly={{ x: 48, duration: 180 }}>{@render item(t)}</div>{/each}
	</div>
	<div role="status" aria-live="polite" class="flex flex-col gap-2">
		{#each polite as t (t.id)}<div animate:flip={{ duration: 200 }} in:fly={{ x: 48, duration: 240 }} out:fly={{ x: 48, duration: 180 }}>{@render item(t)}</div>{/each}
	</div>
</div>
