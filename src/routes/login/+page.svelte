<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { dev } from '$app/env';
	import { ArrowLeft, CircleCheck, Eye, EyeOff, LogIn, ShieldCheck, Smartphone, Sparkles } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { session } from '#lib/stores/session.svelte.ts';
	import { errorText, toast } from '#lib/stores/toast.svelte.ts';
	import { homeFor } from '#lib/nav.ts';
	import Logo from '#lib/components/layout/Logo.svelte';
	import ThemeToggle from '#lib/components/ui/ThemeToggle.svelte';

	const client = useConvexClient();
	const me = useQuery(api.auth.me, () => ({ token: session.token ?? undefined }));
	const setup = useQuery(api.seed.status, {});
	let email = $state(page.url.searchParams.get('email') ?? '');
	let password = $state('');
	let show = $state(false);
	let busy = $state(false);
	let error = $state('');
	const justReset = page.url.searchParams.get('reset') === '1';
	// Second step for accounts with two-step sign-in.
	let challenge = $state<string | null>(null);
	let code = $state('');
	let useRecovery = $state(false);
	let codeInput = $state<HTMLInputElement>();
	$effect(() => {
		if (challenge) codeInput?.focus();
	});
	const ua = () => navigator.userAgent.slice(0, 180);
	function finish(res: { token: string; role: string; mustChangePassword: boolean }) {
		session.set(res.token);
		goto(res.mustChangePassword ? '/change-password' : page.url.searchParams.get('next') ?? homeFor(res.role));
	}

	$effect(() => {
		if (me.data) goto(me.data.mustChangePassword ? '/change-password' : page.url.searchParams.get('next') ?? homeFor(me.data.role), { replaceState: true });
	});

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			const res = await client.mutation(api.auth.login, { email, password, userAgent: ua() });
			if (!res.ok) {
				error = res.error;
				password = '';
				return;
			}
			if (res.twoFactor) {
				challenge = res.challenge;
				code = '';
				useRecovery = false;
				return;
			}
			finish(res);
		} catch (err) {
			error = errorText(err, 'Unable to sign in.');
		} finally {
			busy = false;
		}
	}

	async function submitCode(e: SubmitEvent) {
		e.preventDefault();
		if (!challenge) return;
		busy = true;
		error = '';
		try {
			const res = await client.mutation(api.auth.verifyTwoFactor, { challenge, code, userAgent: ua() });
			if (!res.ok) {
				error = res.error;
				code = '';
				if (res.restart) {
					challenge = null;
					password = '';
				}
				return;
			}
			if (res.usedRecovery)
				toast.info('Recovery code used', `${res.recoveryCodesLeft} left. Create new codes from My account if you are running low.`);
			finish(res);
		} catch (err) {
			error = errorText(err, 'Unable to verify the code.');
		} finally {
			busy = false;
		}
	}

	// Left out of production builds altogether.
	const demo = dev ? [
		['Super admin', 'admin@gbridgelab.com', 'Admin@12345'],
		['Lab scientist', 'scientist@gbridgelab.com', 'Scientist@12345'],
		['Pathologist', 'pathologist@gbridgelab.com', 'Patho@12345'],
		['Front desk', 'frontdesk@gbridgelab.com', 'Desk@12345'],
		['Partner clinic', 'admin@medirest.ng', 'Clinic@12345'],
		['Patient', 'amaka.obi@example.com', 'Patient@12345']
	] : [];
</script>

<svelte:head><title>Sign in · GBridge Diagnostics</title></svelte:head>

<div class="grid min-h-screen lg:grid-cols-2">
	<div class="gradient-hero relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col">
		<Logo dark />
		<div class="my-auto max-w-md">
			<Sparkles class="text-coral-400" />
			<h1 class="mt-4 text-4xl leading-tight font-extrabold">One secure sign-in for the lab, partner clinics and patients.</h1>
			<p class="mt-4 text-white/65">Requests, discounts, invoices, results and certified reports — synced in real time across every dashboard.</p>
			<div class="mt-10 space-y-3">
				{#each ['Role-based access for every team member', 'Sessions expire automatically after 7 days', 'Every action recorded in the audit trail'] as f (f)}
					<p class="flex items-center gap-3 text-sm text-white/80"><ShieldCheck size={18} class="text-sky-300" /> {f}</p>
				{/each}
			</div>
		</div>
		<p class="text-xs text-white/40">© GBridge Diagnostic Centers</p>
	</div>
	<div class="relative flex items-center justify-center bg-slate-50 p-6">
		<ThemeToggle class="absolute top-5 right-5 border-slate-200 text-slate-600 hover:border-brand-300 hover:text-brand-600" />
		<div class="w-full max-w-md">
			<div class="mb-8 lg:hidden"><Logo /></div>
			{#if challenge}
				<span class="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-600"><Smartphone /></span>
				<h2 class="mt-4 text-3xl font-extrabold text-slate-900">Two-step sign-in</h2>
				<p class="mt-1 text-sm text-slate-500">
					{useRecovery ? 'Enter one of the recovery codes you saved when you turned on two-step sign-in.' : 'Open your authenticator app and enter the 6-digit code for GBridge.'}
				</p>
				<form class="mt-8 space-y-4" onsubmit={submitCode}>
					<label class="block">
						<span class="label">{useRecovery ? 'Recovery code' : 'Authentication code'}</span>
						{#if useRecovery}
							<input bind:this={codeInput} class="input mono py-3 text-center text-lg tracking-widest uppercase" bind:value={code} required placeholder="XXXX-XXXX" autocomplete="off" maxlength="9" />
						{:else}
							<input bind:this={codeInput} class="input mono py-3 text-center text-2xl tracking-[0.5em]" bind:value={code} required inputmode="numeric" maxlength="7" placeholder="000000" autocomplete="one-time-code" />
						{/if}
					</label>
					{#if error}<p class="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>{/if}
					<button class="btn btn-primary w-full py-3.5 text-base" disabled={busy}><ShieldCheck size={18} /> {busy ? 'Verifying…' : 'Verify & sign in'}</button>
				</form>
				<div class="mt-5 flex items-center justify-between text-sm">
					<button type="button" class="flex items-center gap-1 font-semibold text-slate-500" onclick={() => ((challenge = null), (error = ''), (password = ''))}><ArrowLeft size={15} /> Back</button>
					<button type="button" class="font-semibold text-brand-600" onclick={() => ((useRecovery = !useRecovery), (code = ''), (error = ''))}>{useRecovery ? 'Use authenticator app' : 'Use a recovery code'}</button>
				</div>
				<p class="mt-6 text-center text-xs text-slate-400">Lost your phone and your recovery codes? Contact GBridge support to reset two-step sign-in.</p>
			{:else}
				<h2 class="text-3xl font-extrabold text-slate-900">Welcome back</h2>
				<p class="mt-1 text-sm text-slate-500">Sign in with the credentials issued by GBridge.</p>
				{#if justReset}
					<p class="mt-6 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CircleCheck size={18} /> Your password was reset. Sign in with your new password.</p>
				{/if}
				<form class="mt-8 space-y-4" onsubmit={submit}>
					<label class="block"><span class="label">Email address</span><input class="input py-3" type="email" bind:value={email} required autocomplete="username" /></label>
					<label class="block">
						<span class="flex items-center justify-between"><span class="label">Password</span><a class="mb-1.5 text-xs font-semibold text-brand-600" href={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ''}`}>Forgot password?</a></span>
						<span class="relative block">
							<input class="input py-3 pr-11" type={show ? 'text' : 'password'} bind:value={password} required autocomplete="current-password" />
							<button type="button" class="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400" onclick={() => (show = !show)} aria-label="Toggle password">{#if show}<EyeOff size={18} />{:else}<Eye size={18} />{/if}</button>
						</span>
					</label>
					{#if error}<p class="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>{/if}
					<button class="btn btn-primary w-full py-3.5 text-base" disabled={busy}><LogIn size={18} /> {busy ? 'Signing in…' : 'Sign in'}</button>
				</form>
			<p class="mt-2 text-center text-sm text-slate-500">Clinic not yet a partner? <a class="font-semibold text-brand-600" href="/partner">Apply here</a></p>
			{#if setup.data && !setup.data.hasUsers}
				<a href="/setup" class="mt-6 block rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">This system has no accounts yet. <span class="font-semibold">Run first-time setup →</span></a>
			{/if}
			{#if dev && setup.data?.hasUsers && setup.data.demoAllowed}
				<div class="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-4">
					<p class="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">Demo accounts (development only)</p>
					<div class="grid gap-1.5">
						{#each demo as [role, e, p] (e)}
							<button type="button" class="flex items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-slate-50" onclick={() => ((email = e), (password = p))}>
								<span class="font-semibold text-slate-700">{role}</span><span class="font-mono text-slate-500">{e}</span>
							</button>
						{/each}
					</div>
				</div>
			{/if}
			{/if}
		</div>
	</div>
</div>
