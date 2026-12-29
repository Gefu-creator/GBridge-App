<script lang="ts">
	import '../app.css';
	import { setupConvex } from 'convex-svelte';
	import { PUBLIC_CONVEX_URL } from '$app/env/public';
	import { page, updated } from '$app/state';
	import { beforeNavigate } from '$app/navigation';
	import Toaster from '#lib/components/ui/Toaster.svelte';

	let { children } = $props();
	setupConvex(PUBLIC_CONVEX_URL);

	// After a deploy, open the next page with a full load so this tab picks up
	// the new code instead of asking for files the deploy replaced.
	beforeNavigate(({ willUnload, to }) => {
		if (updated.current && !willUnload && to?.url) location.href = to.url.href;
	});
</script>

<!-- Public pages render their own <SEO> (title, canonical, JSON-LD). Everything else keeps a plain, noindex default. -->
<svelte:head>
	{#if !page.data.indexable}
		<title>GBridge Diagnostic Centers: Laboratory Management System</title>
		<meta name="description" content="GBridge Diagnostic Centers: partner-clinic referrals, certified laboratory results, WhatsApp and email delivery, and enterprise laboratory management." />
		<meta name="robots" content="noindex, nofollow" />
	{/if}
</svelte:head>

{@render children()}
<Toaster />
