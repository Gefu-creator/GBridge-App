<script lang="ts">
	import { Check, ChevronDown, Search, X } from '@lucide/svelte';
	import { fly } from 'svelte/transition';
	import type { Doc } from '#lib/convex.ts';
	import { naira } from '#lib/utils/format.ts';

	/**
	 * The single, exclusive test selector used everywhere in the software
	 * (lab, partner clinics, walk-in desk). Grouped by category, searchable
	 * by name or code, multi-select.
	 */
	let {
		tests,
		selected = $bindable([]),
		placeholder = 'Select tests / investigations'
	}: { tests: Doc<'tests'>[]; selected?: string[]; placeholder?: string } = $props();

	let open = $state(false);
	let term = $state('');
	let cat = $state<string | null>(null);

	const categories = $derived([...new Set(tests.map((t) => t.category))]);
	const filtered = $derived(
		tests.filter((t) => {
			const q = term.trim().toLowerCase();
			return (!cat || t.category === cat) && (!q || t.name.toLowerCase().includes(q) || t.code.toLowerCase().includes(q) || t.department.toLowerCase().includes(q));
		})
	);
	const groups = $derived(
		[...new Set(filtered.map((t) => t.category))].map((c) => ({ category: c, items: filtered.filter((t) => t.category === c) }))
	);
	const chosen = $derived(selected.map((id) => tests.find((t) => t._id === id)).filter(Boolean) as Doc<'tests'>[]);

	function toggle(id: string) {
		selected = selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id];
	}
</script>

<div class="relative" role="group">
	<button
		type="button"
		class="input flex min-h-[46px] items-center justify-between text-left {open ? 'border-brand-400 ring-4 ring-brand-100' : ''}"
		onclick={() => (open = !open)}
		aria-expanded={open}
	>
		<span class={chosen.length ? 'font-medium text-slate-800' : 'text-slate-400'}>
			{chosen.length ? `${chosen.length} test${chosen.length > 1 ? 's' : ''} selected` : placeholder}
		</span>
		<ChevronDown size={16} class="text-slate-500 transition {open ? 'rotate-180' : ''}" />
	</button>

	{#if open}
		<div class="absolute z-30 mt-2 w-full overflow-hidden rounded-2xl border border-brand-200 bg-white shadow-2xl" transition:fly={{ y: -6, duration: 140 }}>
			<div class="border-b border-slate-100 p-2">
				<label class="relative block">
					<Search size={15} class="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
					<!-- svelte-ignore a11y_autofocus -->
					<input class="w-full rounded-xl bg-slate-50 py-2.5 pr-3 pl-9 text-sm outline-none focus:bg-white focus:ring-2 focus:ring-brand-100" placeholder="Search by test name or code…" bind:value={term} autofocus />
				</label>
				<div class="mt-2 flex gap-1.5 overflow-x-auto pb-1">
					<button type="button" class="chip shrink-0 {cat === null ? 'chip-active' : ''}" onclick={() => (cat = null)}>All</button>
					{#each categories as c (c)}
						<button type="button" class="chip shrink-0 {cat === c ? 'chip-active' : ''}" onclick={() => (cat = cat === c ? null : c)}>{c}</button>
					{/each}
				</div>
			</div>
			<div class="max-h-80 overflow-y-auto py-1">
				{#each groups as g (g.category)}
					<div class="flex items-center justify-between px-4 pt-3 pb-1">
						<p class="text-xs font-bold text-slate-800">{g.category}</p>
						<span class="text-[11px] text-slate-400">{g.items.length}</span>
					</div>
					{#each g.items as t (t._id)}
						{const on = $derived(selected.includes(t._id))}
						<button type="button" class="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-brand-50/60 {on ? 'bg-brand-50' : ''}" onclick={() => toggle(t._id)}>
							<span class="grid size-5 shrink-0 place-items-center rounded-md border {on ? 'border-brand-500 bg-brand-500 text-white' : 'border-slate-300'}">{#if on}<Check size={13} />{/if}</span>
							<span class="min-w-0 flex-1">
								<span class="block truncate text-sm text-slate-700">{t.name}</span>
								<span class="block text-[11px] text-slate-400">{t.code} · {t.sampleType} · {t.turnaroundHours < 24 ? `${t.turnaroundHours}h` : `${Math.round(t.turnaroundHours / 24)}d`} TAT</span>
							</span>
							<span class="text-xs font-semibold text-slate-600">{naira(t.price, 0)}</span>
						</button>
					{/each}
				{:else}
					<p class="px-4 py-8 text-center text-sm text-slate-400">No test matches “{term}”.</p>
				{/each}
			</div>
			<div class="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2.5">
				<span class="text-xs text-slate-500">{selected.length} selected</span>
				<button type="button" class="btn btn-solid btn-sm" onclick={() => (open = false)}>Done</button>
			</div>
		</div>
	{/if}

	{#if chosen.length}
		<div class="mt-3 flex flex-wrap gap-2">
			{#each chosen as t (t._id)}
				<span class="inline-flex items-center gap-1.5 rounded-full bg-navy-50 py-1 pr-1.5 pl-3 text-xs font-semibold text-navy-800 ring-1 ring-navy-100">
					{t.name}
					<button type="button" class="rounded-full p-0.5 text-navy-400 hover:bg-white hover:text-rose-500" onclick={() => toggle(t._id)} aria-label="Remove {t.name}"><X size={12} /></button>
				</span>
			{/each}
		</div>
	{/if}
</div>

<svelte:window onclick={(e) => { if (open && !e.composedPath().some((n) => n instanceof HTMLElement && n.getAttribute('role') === 'group')) open = false; }} />
