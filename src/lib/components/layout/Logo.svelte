<script lang="ts">
	let { dark = false, compact = false, sub = true }: { dark?: boolean; compact?: boolean; sub?: boolean } = $props();
</script>

<a href="/" class="inline-flex flex-col gap-1" aria-label="GBridge Diagnostic Centers home">
	<span class="theme-light inline-flex items-center rounded-full bg-white p-1 pr-1 shadow-sm ring-1 {dark ? 'ring-white/10' : 'ring-slate-200'}">
		<span class="pl-2.5 pr-1.5 text-[19px] leading-none font-extrabold tracking-tight text-brand-500">{compact ? 'G' : 'GBridge'}</span>
		{#if !compact}
			<span class="gradient-brand rounded-full px-2.5 py-1 text-[11px] leading-none font-bold text-white">Labs<span class="text-coral-400">+</span></span>
		{/if}
	</span>
	{#if sub && !compact}
		<span class="pl-1 text-[9.5px] font-semibold tracking-wide {dark ? 'text-white/60' : 'text-slate-500'}">Diagnostic Centers · LIMS</span>
	{/if}
</a>
