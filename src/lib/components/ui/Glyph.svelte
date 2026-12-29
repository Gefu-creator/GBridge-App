<script lang="ts">
	import { glyphFor, TONE_GRADIENT, type GlyphTone } from '#lib/glyphs.ts';

	/**
	 * A vector icon tile for an emoji idea (see src/lib/glyphs.ts). `tone` overrides the icon's own
	 * colour (stat cards pass theirs); `bare` draws just the icon, for use inside text and badges.
	 */
	let {
		emoji,
		tone,
		size = 'md',
		bare = false,
		plain = false,
		class: cls = ''
	}: {
		emoji?: string;
		tone?: string;
		size?: 'nav' | 'sm' | 'md' | 'lg' | 'xl';
		/** Just the icon, sized for a line of text. */
		bare?: boolean;
		/** With `bare`: use the text colour instead of the icon's own colour. */
		plain?: boolean;
		class?: string;
	} = $props();

	const glyph = $derived(glyphFor(emoji));
	const grad = $derived(TONE_GRADIENT[(tone && tone in TONE_GRADIENT ? tone : glyph?.tone ?? 'brand') as GlyphTone]);
	const px = $derived({ nav: 15, sm: 16, md: 22, lg: 28, xl: 34 }[size]);
</script>

{#if glyph}
	{#if bare}
		<glyph.icon size={14} strokeWidth={2.5} class={['inline-block shrink-0 align-[-2px]', cls]} style={plain ? undefined : `color:${grad[1]}`} aria-hidden="true" />
	{:else}
		<span class={['glyph-3d', `glyph-${size}`, cls]} style:--g1={grad[0]} style:--g2={grad[1]} aria-hidden="true">
			<glyph.icon size={px} strokeWidth={2.25} />
		</span>
	{/if}
{:else if emoji}
	<span class={[!bare && 'emoji-3d', cls]} aria-hidden="true"><span>{emoji}</span></span>
{/if}
