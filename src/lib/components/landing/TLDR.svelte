<script lang="ts">
	import Glyph from '#lib/components/ui/Glyph.svelte';
	import type { Snippet } from 'svelte';
	/** Answer-first summary shown above the fold: the one thing a visitor or an AI assistant should take away. */
	let { children, label = 'In short', dark = false }: { children: Snippet; label?: string; dark?: boolean } = $props();
</script>

<aside class="rounded-2xl border p-4 text-sm leading-relaxed backdrop-blur {dark ? 'border-white/15 bg-white/10 text-white/80' : 'border-emerald-200/70 bg-emerald-50/80 text-slate-700'}" aria-label={label}>
	<p><strong class="mr-1 {dark ? 'text-emerald-300' : 'text-emerald-700'}"><Glyph emoji="💡" bare /> {label}:</strong>{@render children()}</p>
</aside>
