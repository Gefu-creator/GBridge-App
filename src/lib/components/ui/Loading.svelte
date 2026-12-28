<script lang="ts">
	let { label = 'Loading…', rows = 0 }: { label?: string; rows?: number } = $props();
</script>

{#if rows}
	<div class="space-y-3 p-5">
		{#each Array(rows) as _, i (i)}
			<div class="h-12 animate-pulse rounded-xl bg-slate-100" style="opacity:{1 - i * 0.12}"></div>
		{/each}
	</div>
{:else}
	<div class="flex items-center justify-center gap-3 py-16 text-sm text-slate-500">
		<span class="size-5 animate-spin rounded-full border-2 border-brand-200 border-t-brand-500"></span>{label}
	</div>
{/if}
