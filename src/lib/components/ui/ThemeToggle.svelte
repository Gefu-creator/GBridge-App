<script lang="ts">
	import { onMount } from 'svelte';
	import { Moon, Sun } from '@lucide/svelte';
	import { theme } from '#lib/stores/theme.svelte.ts';

	let { class: cls = '' }: { class?: string } = $props();
	// Server HTML always shows the light-mode state; switch once mounted so hydration matches.
	let mounted = $state(false);
	onMount(() => (mounted = true));
	const dark = $derived(mounted && theme.resolved === 'dark');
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
