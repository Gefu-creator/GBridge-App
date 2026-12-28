<script lang="ts">
	import { Check, X } from '@lucide/svelte';

	let { value, confirm }: { value: string; confirm?: string } = $props();
	const rules = $derived([
		{ ok: value.length >= 8, label: 'At least 8 characters' },
		{ ok: /[A-Za-z]/.test(value) && /\d/.test(value), label: 'Letters and numbers' },
		...(confirm !== undefined ? [{ ok: !!value && value === confirm, label: 'Both passwords match' }] : [])
	]);
</script>

{#if value}
<ul class="grid gap-1 text-xs" aria-live="polite">
	{#each rules as r (r.label)}
		<li class={['flex items-center gap-1.5', r.ok ? 'text-emerald-600' : 'text-slate-400']}>
			{#if r.ok}<Check size={13} />{:else}<X size={13} />{/if}
			{r.label}
		</li>
	{/each}
</ul>
{/if}
