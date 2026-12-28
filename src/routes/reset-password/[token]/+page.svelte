<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Eye, EyeOff, KeyRound, Unlink } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { session } from '#lib/stores/session.svelte.ts';
	import { errorText, toast } from '#lib/stores/toast.svelte.ts';
	import { passwordOk } from '#lib/utils/password.ts';
	import Logo from '#lib/components/layout/Logo.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import PasswordStrength from '#lib/components/auth/PasswordStrength.svelte';

	const client = useConvexClient();
	const token = $derived(page.params.token ?? '');
	const check = useQuery(api.auth.checkResetToken, () => ({ token }));
	let next = $state('');
	let confirm = $state('');
	let show = $state(false);
	let busy = $state(false);
	let error = $state('');
	let done = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!passwordOk(next)) return (error = 'Use at least 8 characters with letters and numbers.');
		if (next !== confirm) return (error = 'The two passwords do not match.');
		busy = true;
		error = '';
		try {
			const res = await client.mutation(api.auth.resetPassword, { resetToken: token, newPassword: next });
			done = true;
			session.clear();
			toast.success('Password reset', 'Sign in with your new password.');
			goto(`/login?reset=1&email=${encodeURIComponent(res.email)}`, { replaceState: true });
		} catch (err) {
			error = errorText(err, 'Unable to reset your password.');
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Choose a new password · GBridge Diagnostics</title></svelte:head>

<div class="gradient-hero grid min-h-screen place-items-center p-6">
	<div class="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
		<a href="/"><Logo /></a>
		{#if check.isLoading}
			<div class="py-10"><Loading label="Checking your link…" /></div>
		{:else if !check.data?.valid && !done}
			<span class="mt-6 grid size-12 place-items-center rounded-2xl bg-rose-50 text-rose-600"><Unlink /></span>
			<h1 class="mt-4 text-2xl font-extrabold">This link no longer works</h1>
			<p class="mt-2 text-sm text-slate-600">Reset links expire after 30 minutes and work only once. Only the newest link you requested is valid.</p>
			<a href="/forgot-password" class="btn btn-primary mt-6 w-full">Request a new link</a>
			<a href="/login" class="mt-4 block text-center text-sm font-semibold text-brand-600">Back to sign in</a>
		{:else}
			<span class="mt-6 grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-600"><KeyRound /></span>
			<h1 class="mt-4 text-2xl font-extrabold">Choose a new password</h1>
			{#if check.data?.valid}<p class="mt-1 text-sm text-slate-500">For <span class="font-semibold">{check.data.email}</span>. Every device will be signed out.</p>{/if}
			<form class="mt-6 space-y-4" onsubmit={submit}>
				<label class="block">
					<span class="label">New password</span>
					<span class="relative block">
						<input class="input py-3 pr-11" type={show ? 'text' : 'password'} bind:value={next} required autocomplete="new-password" />
						<button type="button" class="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400" onclick={() => (show = !show)} aria-label="Show or hide password">{#if show}<EyeOff size={18} />{:else}<Eye size={18} />{/if}</button>
					</span>
				</label>
				<label class="block"><span class="label">Confirm new password</span><input class="input py-3" type={show ? 'text' : 'password'} bind:value={confirm} required autocomplete="new-password" /></label>
				<PasswordStrength value={next} {confirm} />
				{#if check.data?.valid && check.data.twoFactor}<p class="text-xs text-slate-500">Two-step sign-in stays on: you'll still need your authenticator app to sign in.</p>{/if}
				{#if error}<p class="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>{/if}
				<button class="btn btn-primary w-full py-3" disabled={busy || done}>{busy ? 'Saving…' : 'Reset password'}</button>
			</form>
		{/if}
	</div>
</div>
