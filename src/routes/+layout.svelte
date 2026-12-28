<script lang="ts">
	import '../app.css';
	import { setupConvex } from 'convex-svelte';
	import { PUBLIC_CONVEX_URL } from '$app/env/public';
	import Toaster from '#lib/components/ui/Toaster.svelte';

	let { children } = $props();
	setupConvex(PUBLIC_CONVEX_URL);
</script>

<svelte:head>
	<title>GBridge Diagnostic Centers — Laboratory Management System</title>
	<meta name="description" content="GBridge Diagnostic Centers: partner-clinic referrals, certified laboratory results, WhatsApp and email delivery, and enterprise laboratory management." />
</svelte:head>

{@render children()}
<Toaster />
