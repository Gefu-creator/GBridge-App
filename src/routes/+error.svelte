<script lang="ts">
	import { page } from '$app/state';
	import { Compass } from '@lucide/svelte';
</script>

<div class="gradient-hero grid min-h-screen place-items-center p-6 text-center text-white">
	<div>
		<Compass size={64} class="mx-auto text-coral-400" />
		<p class="mt-6 text-7xl font-extrabold">{page.status}</p>
		<p class="mt-2 text-lg text-white/70">{page.status === 404 ? 'This page could not be found.' : (page.error?.message ?? 'Something went wrong.')}</p>
		<div class="mt-8 flex justify-center gap-3">
			<a href="/" class="btn bg-white text-navy-900">Go home</a>
			<a href="/login" class="btn bg-white/10 text-white ring-1 ring-white/25">Sign in</a>
		</div>
	</div>
</div>
