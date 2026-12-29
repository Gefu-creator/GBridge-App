<script lang="ts">
	import { CircleCheck, CircleExclamationPoint, Info, X } from '@lucide/svelte';
	import { fly } from 'svelte/transition';
	import { toast } from '#lib/stores/toast.svelte.ts';
	const icons = { success: CircleCheck, error: CircleExclamationPoint, info: Info };
	const tones = { success: 'text-emerald-500', error: 'text-rose-500', info: 'text-brand-500' };
</script>

<div class="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
	{#each toast.items as t (t.id)}
		{const Icon = $derived(icons[t.kind])}
		<div class="pointer-events-auto flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl" transition:fly={{ x: 40, duration: 220 }}>
			<Icon size={20} class="mt-0.5 shrink-0 {tones[t.kind]}" />
			<div class="min-w-0 flex-1">
				<p class="text-sm font-semibold text-slate-800">{t.title}</p>
				{#if t.body}<p class="mt-0.5 text-xs text-slate-500">{t.body}</p>{/if}
			</div>
			<button class="text-slate-400 hover:text-slate-600" onclick={() => toast.dismiss(t.id)} aria-label="Dismiss"><X size={16} /></button>
		</div>
	{/each}
</div>
