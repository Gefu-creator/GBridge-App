<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import { page } from '$app/state';
	import { dev } from '$app/env';
	import { ArrowLeft, MailCheck, Send } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { errorText } from '#lib/stores/toast.svelte.ts';
	import Logo from '#lib/components/layout/Logo.svelte';

	const client = useConvexClient();
	let email = $state(page.url.searchParams.get('email') ?? '');
	let busy = $state(false);
	let sent = $state(false);
	let error = $state('');

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			await client.mutation(api.auth.requestPasswordReset, { email });
			sent = true;
		} catch (err) {
			error = errorText(err, 'Unable to send the reset link. Try again.');
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Forgot password · GBridge Diagnostics</title></svelte:head>

<div class="gradient-hero grid min-h-screen place-items-center p-6">
	<div class="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
		<a href="/"><Logo /></a>
		{#if sent}
			<span class="mt-6 grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><MailCheck /></span>
			<h1 class="mt-4 text-2xl font-extrabold">Check your email</h1>
			<p class="mt-2 text-sm text-slate-600">If an active GBridge account uses <span class="font-semibold">{email}</span>, we've sent it a link to reset the password. The link works once and expires in 30 minutes.</p>
			<p class="mt-3 text-sm text-slate-500">No email after a few minutes? Check your spam folder, or ask your clinic administrator or GBridge support to reset it for you.</p>
			{#if dev}
				<p class="mt-4 rounded-xl border border-dashed border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">Development: emails are simulated until <code>RESEND_API_KEY</code> is set. Read the link with <code>npx convex data messages --limit 3</code>.</p>
			{/if}
			<button type="button" class="btn btn-outline mt-6 w-full" onclick={() => (sent = false)}>Use a different email</button>
		{:else}
			<h1 class="mt-6 text-2xl font-extrabold">Forgot your password?</h1>
			<p class="mt-1 text-sm text-slate-500">Enter the email you sign in with. We'll send you a link to choose a new password.</p>
			<form class="mt-6 space-y-4" onsubmit={submit}>
				<label class="block"><span class="label">Email address</span><input class="input py-3" type="email" bind:value={email} required autocomplete="username" /></label>
				{#if error}<p class="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>{/if}
				<button class="btn btn-primary w-full py-3" disabled={busy}><Send size={16} /> {busy ? 'Sending…' : 'Send reset link'}</button>
			</form>
		{/if}
		<a href="/login" class="mt-6 flex items-center justify-center gap-1 text-sm font-semibold text-brand-600"><ArrowLeft size={15} /> Back to sign in</a>
	</div>
</div>
