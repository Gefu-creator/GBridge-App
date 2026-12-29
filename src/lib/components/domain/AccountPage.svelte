<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import { KeyRound, Save } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { COUNCILS, HOSPITAL_ROLES, LAB_ROLES, ROLES, type Role } from '#convex/lib/constants.ts';
	import PageHeader from '../ui/PageHeader.svelte';
	import Field from '../ui/Field.svelte';
	import Avatar from '../ui/Avatar.svelte';
	import TwoFactorCard from '../auth/TwoFactorCard.svelte';
	import PasswordStrength from '../auth/PasswordStrength.svelte';
	import { passwordOk } from '#lib/utils/password.ts';

	const client = useConvexClient();
	const viewer = useViewer();
	const v = viewer();
	let profile = $state({ name: v.name, phone: v.phone ?? '', title: v.title ?? '', council: v.council ?? '', licenseNo: v.licenseNo ?? '' });
	let pw = $state({ current: '', next: '', confirm: '' });
	let busy = $state(false);
	const isStaff = [...LAB_ROLES, ...HOSPITAL_ROLES].includes(v.role as Role);

	async function saveProfile(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await client.mutation(api.auth.updateProfile, { token: tok(), name: profile.name, phone: profile.phone || undefined, title: profile.title || undefined, council: profile.council || undefined, licenseNo: profile.licenseNo || undefined });
			toast.success('Profile saved');
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	async function changePw(e: SubmitEvent) {
		e.preventDefault();
		if (!passwordOk(pw.next)) return toast.error(new Error('Use at least 8 characters with letters and numbers.'));
		if (pw.next !== pw.confirm) return toast.error(new Error('The new passwords do not match.'));
		busy = true;
		try {
			await client.mutation(api.auth.changePassword, { token: tok(), currentPassword: pw.current, newPassword: pw.next });
			toast.success('Password changed', 'Other devices have been signed out.');
			pw = { current: '', next: '', confirm: '' };
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>My account · GBridge</title></svelte:head>

<PageHeader title="My account" subtitle="Your personal details, professional licence and security." />
<div class="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
	<form class="card card-pad space-y-5" onsubmit={saveProfile}>
		<div class="flex items-center gap-4">
			<Avatar name={v.name} size="xl" />
			<div><p class="text-lg font-extrabold">{v.name}</p><p class="text-sm text-slate-500">{v.email} · {ROLES[v.role as Role]}</p>{#if v.clinic}<p class="text-xs text-slate-400">{v.clinic.name} · {v.clinic.code}</p>{/if}</div>
		</div>
		<div class="grid gap-4 sm:grid-cols-2">
			<Field label="Full name" required><input class="input" bind:value={profile.name} required /></Field>
			<Field label="Phone"><input class="input" type="tel" bind:value={profile.phone} /></Field>
			{#if isStaff}
				<Field label="Professional title" hint="Printed on certified reports"><input class="input" bind:value={profile.title} placeholder="e.g. Senior Medical Laboratory Scientist" /></Field>
				<Field label="Regulatory council"><select class="input" bind:value={profile.council}><option value="">—</option>{#each Object.keys(COUNCILS) as k (k)}<option>{k}</option>{/each}</select></Field>
				<Field label="Licence number" hint="Required to certify reports"><input class="input" bind:value={profile.licenseNo} /></Field>
			{/if}
		</div>
		<div class="flex justify-end"><button class="btn btn-primary" disabled={busy}><Save size={16} /> Save profile</button></div>
	</form>
	<div class="space-y-6">
	<form id="password" class="card card-pad space-y-4" onsubmit={changePw}>
		<div class="flex items-center gap-2"><KeyRound size={18} class="text-brand-500" /><h3 class="section-title">Change password</h3></div>
		<Field label="Current password" required><input class="input" type="password" bind:value={pw.current} required autocomplete="current-password" /></Field>
		<Field label="New password" required><input class="input" type="password" minlength="8" bind:value={pw.next} required autocomplete="new-password" /></Field>
		<Field label="Confirm new password" required><input class="input" type="password" bind:value={pw.confirm} required autocomplete="new-password" /></Field>
		<PasswordStrength value={pw.next} confirm={pw.confirm} />
		<button class="btn btn-navy w-full" disabled={busy}>Update password</button>
	</form>
	<TwoFactorCard />
	</div>
</div>
