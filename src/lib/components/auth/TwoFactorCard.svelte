<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import QRCode from 'qrcode';
	import { Copy, Download, RefreshCw, ShieldCheck, ShieldOff, Smartphone } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { errorText, toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import Modal from '../ui/Modal.svelte';
	import Badge from '../ui/Badge.svelte';

	/** Called when the recovery codes have been saved and the dialog closes. */
	let { ondone }: { ondone?: () => void } = $props();

	const client = useConvexClient();
	const viewer = useViewer();
	const enabled = $derived(viewer().twoFactorEnabled);
	const codesLeft = $derived(viewer().recoveryCodesLeft);
	const required = $derived(viewer().twoFactorRequired);

	type Stage = 'scan' | 'codes';
	let setupOpen = $state(false);
	let stage = $state<Stage>('scan');
	let secret = $state('');
	let qr = $state('');
	let code = $state('');
	let codes = $state<string[]>([]);
	let saved = $state(false);
	let error = $state('');
	let busy = $state(false);

	let disableOpen = $state(false);
	let password = $state('');
	let regenOpen = $state(false);

	const groupedSecret = $derived(secret.replace(/(.{4})/g, '$1 ').trim());

	async function startSetup() {
		busy = true;
		error = '';
		try {
			const res = await client.mutation(api.auth.startTwoFactorSetup, { token: tok() });
			secret = res.secret;
			qr = await QRCode.toDataURL(res.otpauthUrl, { margin: 1, width: 220, color: { dark: '#0d2152' } });
			code = '';
			stage = 'scan';
			saved = false;
			setupOpen = true;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}

	async function confirmSetup(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			const res = await client.mutation(api.auth.confirmTwoFactorSetup, { token: tok(), code });
			codes = res.recoveryCodes;
			secret = '';
			qr = '';
			stage = 'codes';
		} catch (err) {
			error = errorText(err);
			code = '';
		} finally {
			busy = false;
		}
	}

	async function regenerate(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			const res = await client.mutation(api.auth.regenerateRecoveryCodes, { token: tok(), code });
			codes = res.recoveryCodes;
			saved = false;
			regenOpen = false;
			stage = 'codes';
			setupOpen = true;
		} catch (err) {
			error = errorText(err);
			code = '';
		} finally {
			busy = false;
		}
	}

	async function disable(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			await client.mutation(api.auth.disableTwoFactor, { token: tok(), password });
			toast.success('Two-step sign-in turned off');
			disableOpen = false;
		} catch (err) {
			error = errorText(err);
		} finally {
			busy = false;
			password = '';
		}
	}

	const codesText = () =>
		`GBridge Diagnostics — recovery codes for ${viewer().email}\nEach code works once. Keep them somewhere safe.\n\n${codes.join('\n')}\n`;
	async function copyCodes() {
		await navigator.clipboard.writeText(codesText());
		toast.success('Recovery codes copied');
	}
	function downloadCodes() {
		const url = URL.createObjectURL(new Blob([codesText()], { type: 'text/plain' }));
		const a = document.createElement('a');
		a.href = url;
		a.download = 'gbridge-recovery-codes.txt';
		a.click();
		URL.revokeObjectURL(url);
	}
	function closeSetup() {
		const finished = stage === 'codes' && saved;
		setupOpen = false;
		codes = [];
		secret = '';
		qr = '';
		error = '';
		if (finished) ondone?.();
	}
</script>

<section id="two-factor" class="card card-pad space-y-4">
	<div class="flex items-center justify-between gap-2">
		<div class="flex items-center gap-2"><ShieldCheck size={18} class="text-brand-500" /><h3 class="section-title">Two-step sign-in</h3></div>
		<Badge tone={enabled ? 'emerald' : 'slate'} dot>{enabled ? 'On' : 'Off'}</Badge>
	</div>
	{#if enabled}
		<p class="text-sm text-slate-600">You sign in with your password and a code from your authenticator app.</p>
		<p class={['rounded-xl px-3 py-2 text-xs', codesLeft <= 2 ? 'bg-amber-50 text-amber-800' : 'bg-slate-50 text-slate-600']}>
			{codesLeft} unused recovery code{codesLeft === 1 ? '' : 's'}{codesLeft <= 2 ? ' — create new ones so you don’t get locked out.' : '.'}
		</p>
		<div class="grid gap-2 sm:grid-cols-2">
			<button class="btn btn-outline btn-sm" onclick={() => ((regenOpen = true), (code = ''), (error = ''))}><RefreshCw size={14} /> New recovery codes</button>
			{#if !required}<button class="btn btn-ghost btn-sm text-rose-600" onclick={() => ((disableOpen = true), (password = ''), (error = ''))}><ShieldOff size={14} /> Turn off</button>{/if}
		</div>
		{#if required}<p class="text-xs text-slate-500">Your role requires two-step sign-in, so it stays on.</p>{/if}
	{:else}
		<p class="text-sm text-slate-600">Protect patient data even if your password leaks: after your password, you’ll also enter a 6-digit code from an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password, Authy…).</p>
		<button class="btn btn-navy w-full" onclick={startSetup} disabled={busy}><Smartphone size={16} /> Turn on two-step sign-in</button>
	{/if}
</section>

<Modal open={setupOpen} onclose={closeSetup} title={stage === 'scan' ? 'Set up two-step sign-in' : 'Save your recovery codes'} subtitle={stage === 'scan' ? 'Step 1 of 2 — connect your authenticator app' : 'Step 2 of 2 — your way back in if you lose your phone'} size="md">
	{#if stage === 'scan'}
		<form class="space-y-5" onsubmit={confirmSetup}>
			<div class="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
				{#if qr}<img src={qr} alt="QR code to scan with your authenticator app" class="size-44 shrink-0 rounded-2xl border border-slate-200 p-2" />{/if}
				<ol class="list-decimal space-y-2 pl-5 text-sm text-slate-600">
					<li>Open your authenticator app and choose <span class="font-semibold">add account</span>.</li>
					<li>Scan this QR code. Can’t scan? Enter this key instead:<code class="mono mt-1 block rounded-lg bg-slate-100 px-2 py-1.5 text-xs font-bold tracking-wider break-all text-slate-800">{groupedSecret}</code></li>
					<li>Type the 6-digit code the app shows.</li>
				</ol>
			</div>
			<label class="block">
				<span class="label">6-digit code</span>
				<input class="input mono py-3 text-center text-2xl tracking-[0.5em]" bind:value={code} required inputmode="numeric" maxlength="7" placeholder="000000" autocomplete="one-time-code" />
			</label>
			{#if error}<p class="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>{/if}
			<div class="flex justify-end gap-2">
				<button type="button" class="btn btn-ghost" onclick={closeSetup}>Cancel</button>
				<button class="btn btn-primary" disabled={busy}>{busy ? 'Checking…' : 'Verify & turn on'}</button>
			</div>
		</form>
	{:else}
		<div class="space-y-4">
			<p class="text-sm text-slate-600">If you lose your phone, sign in with one of these codes. <span class="font-semibold">Each code works once, and this is the only time you’ll see them.</span> Print them or keep them in a password manager.</p>
			<ul class="grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 p-4" aria-label="Recovery codes">
				{#each codes as c (c)}<li class="mono rounded-lg bg-white px-3 py-2 text-center text-sm font-bold tracking-wider text-slate-800 shadow-sm">{c}</li>{/each}
			</ul>
			<div class="grid gap-2 sm:grid-cols-2">
				<button type="button" class="btn btn-outline btn-sm" onclick={copyCodes}><Copy size={14} /> Copy</button>
				<button type="button" class="btn btn-outline btn-sm" onclick={downloadCodes}><Download size={14} /> Download .txt</button>
			</div>
			<label class="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" bind:checked={saved} /> I’ve saved these recovery codes somewhere safe</label>
			<div class="flex justify-end"><button type="button" class="btn btn-primary" disabled={!saved} onclick={closeSetup}>Done</button></div>
		</div>
	{/if}
</Modal>

<Modal bind:open={regenOpen} title="Create new recovery codes" subtitle="Your old codes stop working." size="sm">
	<form class="space-y-4" onsubmit={regenerate}>
		<label class="block"><span class="label">Code from your authenticator app</span><input class="input mono py-3 text-center text-xl tracking-[0.4em]" bind:value={code} required inputmode="numeric" maxlength="7" placeholder="000000" autocomplete="one-time-code" /></label>
		{#if error}<p class="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>{/if}
		<div class="flex justify-end gap-2"><button type="button" class="btn btn-ghost" onclick={() => (regenOpen = false)}>Cancel</button><button class="btn btn-primary" disabled={busy}>Create codes</button></div>
	</form>
</Modal>

<Modal bind:open={disableOpen} title="Turn off two-step sign-in?" subtitle="Your account will be protected by your password only." size="sm">
	<form class="space-y-4" onsubmit={disable}>
		<label class="block"><span class="label">Confirm with your password</span><input class="input" type="password" bind:value={password} required autocomplete="current-password" /></label>
		{#if error}<p class="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>{/if}
		<div class="flex justify-end gap-2"><button type="button" class="btn btn-ghost" onclick={() => (disableOpen = false)}>Cancel</button><button class="btn btn-danger" disabled={busy}>Turn off</button></div>
	</form>
</Modal>
