<script lang="ts">
	let { segments, size = 150, label, sub }: { segments: { label: string; value: number; color: string }[]; size?: number; label?: string; sub?: string } = $props();
	const total = $derived(segments.reduce((s, x) => s + x.value, 0) || 1);
	const arcs = $derived.by(() => {
		let acc = 0;
		return segments.map((s) => {
			const start = acc / total;
			acc += s.value;
			return { ...s, start, frac: s.value / total };
		});
	});
	const r = 52;
	const C = 2 * Math.PI * r;
</script>

<div class="flex items-center gap-5">
	<div class="relative shrink-0" style="width:{size}px;height:{size}px">
		<svg viewBox="0 0 140 140" class="-rotate-90">
			<circle cx="70" cy="70" r={r} fill="none" class="stroke-slate-100" stroke-width="16" />
			{#each arcs as a (a.label)}
				{#if a.frac > 0}
					<circle cx="70" cy="70" r={r} fill="none" stroke={a.color} stroke-width="16" stroke-dasharray="{a.frac * C} {C}" stroke-dashoffset={-a.start * C} stroke-linecap="butt" />
				{/if}
			{/each}
		</svg>
		<div class="absolute inset-0 grid place-items-center text-center">
			<div>
				<p class="text-xl font-extrabold text-slate-900">{label ?? total}</p>
				{#if sub}<p class="text-[10px] text-slate-400">{sub}</p>{/if}
			</div>
		</div>
	</div>
	<ul class="space-y-2 text-sm">
		{#each segments as s (s.label)}
			<li class="flex items-center gap-2"><span class="size-2.5 rounded-full" style="background:{s.color}"></span><span class="text-slate-600">{s.label}</span><span class="ml-auto pl-3 font-bold text-slate-800">{s.value}</span></li>
		{/each}
	</ul>
</div>
