<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { Compass, WifiOff, TriangleExclamationPoint, RotateCw, House, ArrowLeft } from '@lucide/svelte';

	const status = $derived(page.status);
	const notFound = $derived(status === 404);
	const unreachable = $derived(status === 503);
	const title = $derived(notFound ? 'Page not found' : unreachable ? 'Page could not load' : 'Something went wrong');
	const detail = $derived.by(() => {
		if (notFound) return 'The address may be mistyped, or the page has moved. Check the link, or go back.';
		const msg = page.error?.message;
		// SvelteKit's default text says nothing useful to a visitor.
		if (!msg || msg === 'Internal Error') return 'An unexpected problem stopped this page from opening. Trying again usually fixes it.';
		return msg;
	});

	// Full page load of the address that failed, so fresh code is fetched.
	function retry() {
		location.assign(page.url.href);
	}

	onMount(() => {
		if (!unreachable) return;
		// When the connection comes back, open the page again without waiting for a click.
		const back = () => retry();
		window.addEventListener('online', back, { once: true });
		return () => window.removeEventListener('online', back);
	});
</script>

<svelte:head>
	<title>{title} · GBridge</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<main class="gradient-hero grid min-h-screen place-items-center p-6 text-center text-white">
	<div class="max-w-md">
		{#if notFound}
			<Compass size={64} class="mx-auto text-coral-400" aria-hidden="true" />
		{:else if unreachable}
			<WifiOff size={64} class="mx-auto text-coral-400" aria-hidden="true" />
		{:else}
			<TriangleExclamationPoint size={64} class="mx-auto text-coral-400" aria-hidden="true" />
		{/if}
		<p class="mt-6 text-7xl font-extrabold" aria-hidden="true">{status}</p>
		<h1 class="mt-3 text-2xl font-bold">{title}</h1>
		<p class="mt-2 text-white/75">{detail}</p>
		<div class="mt-8 flex flex-wrap justify-center gap-3">
			{#if !notFound}
				<button type="button" class="btn bg-white text-navy-900" onclick={retry}><RotateCw size={16} aria-hidden="true" /> Try again</button>
			{/if}
			<button type="button" class={['btn', notFound ? 'bg-white text-navy-900' : 'bg-white/10 text-white ring-1 ring-white/25']} onclick={() => history.back()}><ArrowLeft size={16} aria-hidden="true" /> Go back</button>
			<a href="/" class="btn bg-white/10 text-white ring-1 ring-white/25"><House size={16} aria-hidden="true" /> Home</a>
		</div>
	</div>
</main>
