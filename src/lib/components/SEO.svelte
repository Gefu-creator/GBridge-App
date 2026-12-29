<script lang="ts">
	/**
	 * One head component for every public page: title, description, canonical URL,
	 * Open Graph, Twitter card, robots and the JSON-LD graph. Private pages use the
	 * default (noindex) and are also sent an X-Robots-Tag header from hooks.server.ts.
	 */
	import { page } from '$app/state';
	import { SITE } from '#lib/seo/site.ts';

	let {
		title,
		description = SITE.description,
		path,
		image = SITE.image,
		indexable = true,
		jsonLd
	}: { title: string; description?: string; path?: string; image?: string; indexable?: boolean; jsonLd?: string } = $props();

	const origin = $derived(page.url.origin);
	const canonical = $derived(origin + (path ?? page.url.pathname));
	const img = $derived(image.startsWith('http') ? image : origin + image);
	const full = $derived(title.includes(SITE.short) ? title : `${title} · ${SITE.short}`);
</script>

<svelte:head>
	<title>{full}</title>
	<meta name="description" content={description} />
	<meta name="robots" content={indexable ? 'index, follow, max-image-preview:large, max-snippet:-1' : 'noindex, nofollow'} />
	<link rel="canonical" href={canonical} />
	<meta property="og:site_name" content={SITE.name} />
	<meta property="og:locale" content="en_NG" />
	<meta property="og:type" content="website" />
	<meta property="og:title" content={full} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={canonical} />
	<meta property="og:image" content={img} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="{SITE.name}: {SITE.tagline}" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={full} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={img} />
	{#if jsonLd}{@html `<script type="application/ld+json">${jsonLd}</script>`}{/if}
</svelte:head>
