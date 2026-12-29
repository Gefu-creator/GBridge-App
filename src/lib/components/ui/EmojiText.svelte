<script lang="ts">
	import { splitEmoji } from '#lib/glyphs.ts';
	import Glyph from './Glyph.svelte';

	/** Text that may start with an emoji (server-written titles): the emoji is drawn as an icon. */
	let { text }: { text: string } = $props();
	const parts = $derived(splitEmoji(text));
</script>

{#if parts.emoji}<Glyph emoji={parts.emoji} bare class="mr-1" />{/if}{parts.text}
