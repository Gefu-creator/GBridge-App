<script lang="ts">
	let {
		data,
		height = 180,
		format = (n: number) => String(n),
		color = 'url(#gb-bar)'
	}: { data: { label: string; value: number }[]; height?: number; format?: (n: number) => string; color?: string } = $props();
	const max = $derived(Math.max(1, ...data.map((d) => d.value)));
	let hover = $state<number | null>(null);
</script>

<div class="relative" style="height:{height}px">
	<svg class="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 {data.length * 40} {height}" preserveAspectRatio="none" aria-hidden="true">
		<defs>
			<linearGradient id="gb-bar" x1="0" x2="0" y1="0" y2="1">
				<stop offset="0" stop-color="#38bdf8" />
				<stop offset="1" stop-color="#2563eb" />
			</linearGradient>
		</defs>
		{#each [0.25, 0.5, 0.75] as g (g)}
			<line x1="0" x2={data.length * 40} y1={(height - 22) * g} y2={(height - 22) * g} class="stroke-slate-200" stroke-dasharray="3 4" vector-effect="non-scaling-stroke" />
		{/each}
		{#each data as d, i (d.label)}
			{const h = $derived(Math.max(2, (d.value / max) * (height - 30)))}
			<rect x={i * 40 + 9} y={height - 22 - h} width="22" height={h} rx="6" fill={color} opacity={hover === null || hover === i ? 1 : 0.45} />
		{/each}
	</svg>
	<div class="absolute inset-x-0 bottom-0 grid" style="grid-template-columns:repeat({data.length},1fr)">
		{#each data as d, i (d.label)}
			<button class="text-center text-[10px] text-slate-400" style="height:{height}px;display:flex;align-items:flex-end;justify-content:center" onmouseenter={() => (hover = i)} onmouseleave={() => (hover = null)}>
				{d.label}
			</button>
		{/each}
	</div>
	{#if hover !== null}
		<div class="pointer-events-none absolute -top-2 rounded-lg bg-navy-900 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-lg" style="left:calc({((hover + 0.5) / data.length) * 100}% - 40px)">
			{data[hover].label}: {format(data[hover].value)}
		</div>
	{/if}
</div>
