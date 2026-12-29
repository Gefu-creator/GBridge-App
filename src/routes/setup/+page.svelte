<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { Database, Rocket } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { errorText, toast } from '#lib/stores/toast.svelte.ts';
	import Logo from '#lib/components/layout/Logo.svelte';

	const client = useConvexClient();
	const status = useQuery(api.seed.status, {});
	let form = $state({ name: '', email: '', password: '' });
	let busy = $state(false);
	let error = $state('');

	async function firstRun(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await client.mutation(api.seed.firstRun, form);
			toast.success('Owner account created', 'Sign in to start onboarding clinics.');
			goto('/login');
		} catch (err) {
			error = errorText(err);
		} finally {
			busy = false;
		}
	}
	async function demo() {
		busy = true;
		try {
			await client.mutation(api.seed.demo, {});
			toast.success('Demo data loaded');
			goto('/login');
		} catch (err) {
			error = errorText(err);
		} finally {
			busy = false;
		}
	}
</script>

<div class="gradient-hero grid min-h-screen place-items-center p-6">
	<div class="w-full max-w-3xl rounded-3xl bg-white p-8 shadow-2xl">
		<Logo />
		<h1 class="mt-6 text-2xl font-extrabold">First-time setup</h1>
		{#if status.data?.hasUsers}
			<p class="mt-2 text-slate-500">This deployment is already configured. <a class="font-semibold text-brand-600" href="/login">Go to sign in →</a></p>
		{:else}
			<p class="mt-1 text-sm text-slate-500">Create the owner (super administrator) account{status.data?.demoAllowed ? ', or load a realistic demo dataset to explore every workflow' : ''}.</p>
			<div class="mt-8 grid gap-6 {status.data?.demoAllowed ? 'md:grid-cols-2' : ''}">
				<form class="rounded-2xl border border-slate-200 p-6" onsubmit={firstRun}>
					<Rocket class="text-brand-500" />
					<p class="mt-3 font-bold">Production start</p>
					<div class="mt-4 space-y-3">
						<input class="input" placeholder="Full name" bind:value={form.name} required />
						<input class="input" type="email" placeholder="Email" bind:value={form.email} required />
						<input class="input" type="password" minlength="8" placeholder="Password (8+ characters)" bind:value={form.password} required />
					</div>
					<button class="btn btn-primary mt-4 w-full" disabled={busy}>Create owner & catalog</button>
				</form>
				{#if status.data?.demoAllowed}
				<div class="rounded-2xl border border-slate-200 bg-slate-50 p-6">
					<Database class="text-violet-500" />
					<p class="mt-3 font-bold">Demo dataset</p>
					<p class="mt-2 text-sm text-slate-500">3 partner clinics with discount rules, 1 pending application, 8 patients, 10 requests across every stage, staff accounts for each role.</p>
					<button class="btn btn-navy mt-6 w-full" disabled={busy} onclick={demo}>Load demo data</button>
				</div>
				{/if}
			</div>
			{#if error}<p class="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>{/if}
		{/if}
	</div>
</div>
