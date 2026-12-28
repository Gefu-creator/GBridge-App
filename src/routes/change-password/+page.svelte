<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { KeyRound } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { session, tok } from '#lib/stores/session.svelte.ts';
	import { errorText, toast } from '#lib/stores/toast.svelte.ts';
	import { homeFor } from '#lib/nav.ts';
	import Logo from '#lib/components/layout/Logo.svelte';
	import PasswordStrength from '#lib/components/auth/PasswordStrength.svelte';
	import { passwordOk } from '#lib/utils/password.ts';

	const client = useConvexClient();
	const me = useQuery(api.auth.me, () => ({ token: session.token ?? undefined }));
	let current = $state('');
	let next = $state('');
	let confirm = $state('');
	let error = $state('');
	let busy = $state(false);
	$effect(() => {
		if (!session.token || me.data === null) goto('/login');
	});

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!passwordOk(next)) return (error = 'Use at least 8 characters with letters and numbers.');
		if (next !== confirm) return (error = 'The new passwords do not match.');
		busy = true;
		try {
			await client.mutation(api.auth.changePassword, { token: tok(), currentPassword: current, newPassword: next });
			toast.success('Password updated');
			goto(homeFor(me.data!.role));
		} catch (err) {
			error = errorText(err);
		} finally {
			busy = false;
		}
	}
</script>

<div class="gradient-hero grid min-h-screen place-items-center p-6">
	<form class="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl" onsubmit={submit}>
		<Logo />
		<span class="mt-6 grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-600"><KeyRound /></span>
		<h1 class="mt-4 text-2xl font-extrabold">Set your new password</h1>
		<p class="mt-1 text-sm text-slate-500">Hi {me.data?.name ?? ''}, for your security please replace the temporary password you received.</p>
		<div class="mt-6 space-y-4">
			<label class="block"><span class="label">Temporary password</span><input class="input" type="password" bind:value={current} required /></label>
			<label class="block"><span class="label">New password</span><input class="input" type="password" minlength="8" bind:value={next} required /></label>
			<label class="block"><span class="label">Confirm new password</span><input class="input" type="password" bind:value={confirm} required /></label>
			<PasswordStrength value={next} {confirm} />
		</div>
		{#if error}<p class="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>{/if}
		<button class="btn btn-primary mt-6 w-full py-3" disabled={busy}>Save & continue</button>
		<button type="button" class="mt-3 w-full text-center text-xs text-slate-500" onclick={() => (session.clear(), goto('/login'))}>Sign out</button>
	</form>
</div>
