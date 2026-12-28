<script lang="ts">
	let { tabs, value = $bindable() }: { tabs: { id: string; label: string; count?: number }[]; value: string } = $props();
</script>

<div class="flex gap-6 overflow-x-auto border-b border-slate-200">
	{#each tabs as t (t.id)}
		<button
			class="relative -mb-px flex items-center gap-2 border-b-2 pb-3 text-sm font-semibold whitespace-nowrap transition {value === t.id ? 'border-coral-500 text-coral-600' : 'border-transparent text-slate-500 hover:text-slate-800'}"
			onclick={() => (value = t.id)}
		>
			{t.label}
			{#if t.count !== undefined}
				<span class="rounded-full px-2 py-0.5 text-[10px] {value === t.id ? 'bg-coral-500 text-white' : 'bg-slate-100 text-slate-500'}">{t.count}</span>
			{/if}
		</button>
	{/each}
</div>
