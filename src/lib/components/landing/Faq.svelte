<script lang="ts">
	import Glyph from '#lib/components/ui/Glyph.svelte';
	import { ChevronDown } from '@lucide/svelte';
	import type { Faq } from '#lib/seo/faq.ts';

	let { faqs, id = 'faq', heading = 'Frequently asked questions' }: { faqs: Faq[]; id?: string; heading?: string } = $props();
</script>

<section {id} class="mx-auto max-w-4xl px-6 py-20" aria-labelledby="{id}-title">
	<p class="text-center text-xs font-bold tracking-widest text-brand-600 uppercase"><Glyph emoji="❓" bare /> Answers</p>
	<h2 id="{id}-title" class="mt-3 text-center text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{heading}</h2>
	<div class="mt-10 space-y-3">
		{#each faqs as f, i (f.q)}
			<details class="card card-hover group overflow-hidden" name={id}>
				<summary class="flex cursor-pointer list-none items-center justify-between gap-4 p-5 text-left font-bold text-slate-900 marker:hidden focus-visible:outline-2 focus-visible:outline-brand-500 [&::-webkit-details-marker]:hidden" id="{id}-q{i + 1}">
					<h3 class="text-base">{f.q}</h3>
					<ChevronDown size={20} class="shrink-0 text-brand-500 transition group-open:rotate-180" />
				</summary>
				<p class="px-5 pb-5 text-sm leading-relaxed text-slate-600">{f.a}</p>
			</details>
		{/each}
	</div>
</section>
