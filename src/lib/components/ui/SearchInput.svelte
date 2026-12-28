<script lang="ts">
	import { Search } from '@lucide/svelte';
	let { value = $bindable(''), placeholder = 'Search…', class: cls = '' }: { value?: string; placeholder?: string; class?: string } = $props();
</script>

<label class="relative block {cls}">
	<Search size={16} class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
	<input class="input rounded-full pl-10" type="search" bind:value {placeholder} />
</label>
