<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { ArrowRight, ShieldCheck } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { session } from '#lib/stores/session.svelte.ts';
	import { homeFor } from '#lib/nav.ts';
	import { provideViewer } from '#lib/viewer.svelte.ts';
	import Logo from '#lib/components/layout/Logo.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import TwoFactorCard from '#lib/components/auth/TwoFactorCard.svelte';

	const client = useConvexClient();
	const me = useQuery(api.auth.me, () => ({ token: session.token ?? undefined }));
	provideViewer(() => me.data);

	$effect(() => {
		if (!session.token || me.data === null) goto('/login', { replace: true });
		else if (me.data?.mustChangePassword) goto('/change-password', { replace: true });
	});

	const proceed = () => goto(homeFor(me.data!.role), { replace: true });
	async function signOut() {
		const token = session.token;
		session.clear();
		if (token) await client.mutation(api.auth.logout, { token }).catch(() => {});
		goto('/login');
	}
</script>

<svelte:head><title>Set up two-step sign-in · GBridge</title></svelte:head>

<div class="gradient-hero grid min-h-screen place-items-center p-6">
	<div class="w-full max-w-lg space-y-4">
		<div class="rounded-3xl bg-white p-8 shadow-2xl">
			<Logo />
			<span class="mt-6 grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-600"><ShieldCheck /></span>
			<h1 class="mt-4 text-2xl font-extrabold">Protect your account to continue</h1>
			<p class="mt-1 text-sm text-slate-500">
				Hi {me.data?.name ?? ''}. Your role can see and approve sensitive records, so it needs two-step sign-in. It takes about a minute with an authenticator app on your phone.
			</p>
		</div>
		{#if me.data}
			<TwoFactorCard ondone={proceed} />
			{#if me.data.twoFactorEnabled}
				<button class="btn btn-primary w-full py-3" onclick={proceed}>Continue <ArrowRight size={16} /></button>
			{/if}
		{:else}
			<div class="card card-pad"><Loading rows={2} /></div>
		{/if}
		<button type="button" class="w-full text-center text-xs font-semibold text-white/80" onclick={signOut}>Sign out</button>
	</div>
</div>
