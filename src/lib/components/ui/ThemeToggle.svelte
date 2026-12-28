<script lang="ts">
	import { Moon, Sun } from '@lucide/svelte';
	import { theme } from '#lib/stores/theme.svelte.ts';

	let { class: cls = '' }: { class?: string } = $props();
	const dark = $derived(theme.resolved === 'dark');
</script>

<button
	type="button"
	class={['grid size-10 shrink-0 place-items-center rounded-full border transition', cls]}
	onclick={() => theme.toggle()}
	aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
	aria-pressed={dark}
	title={dark ? 'Light mode' : 'Dark mode'}
>
	{#if dark}<Sun size={18} />{:else}<Moon size={18} />{/if}
</button>
