<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Building, Receipt, Send, ShieldCheck } from '@lucide/svelte';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { api } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const q = useQuery(api.admin.settings, () => withToken());
	type S = NonNullable<typeof q.data>;
	let s = $state<S | null>(null);
	$effect(() => {
		if (q.data && !s) s = structuredClone($state.snapshot(q.data) as S);
	});
	let busy = $state('');

	async function save(key: 'labProfile' | 'billing' | 'delivery' | 'security') {
		if (!s) return;
		busy = key;
		try {
			const value = $state.snapshot(s[key]) as Record<string, unknown>;
			if (key === 'billing') Object.assign(value, { invoiceDueDays: Number(value.invoiceDueDays) });
			await client.mutation(api.admin.saveSettings, { token: tok(), key, value });
			toast.success('Settings saved');
		} catch (err) {
			toast.error(err);
		} finally {
			busy = '';
		}
	}
</script>

<svelte:head><title>System settings · GBridge Admin</title></svelte:head>

<PageHeader eyebrow="Admin console" title="System settings" subtitle="Laboratory identity on reports and invoices, billing policy and result delivery." />

{#if !s}
	<Loading rows={4} />
{:else}
	<div class="grid gap-6 xl:grid-cols-2">
		<form class="card card-pad xl:row-span-2" onsubmit={(e) => (e.preventDefault(), save('labProfile'))}>
			<p class="section-title flex items-center gap-2"><Building size={18} class="text-brand-500" /> Laboratory profile</p>
			<p class="mb-4 text-xs text-slate-500">Printed on the letterhead of every certified report and invoice.</p>
			<div class="grid gap-4 sm:grid-cols-2">
				<Field label="Laboratory name" class="sm:col-span-2"><input class="input" bind:value={s.labProfile.name} required /></Field>
				<Field label="Tagline" class="sm:col-span-2"><input class="input" bind:value={s.labProfile.tagline} /></Field>
				<Field label="Address" class="sm:col-span-2"><input class="input" bind:value={s.labProfile.address} /></Field>
				<Field label="Phone"><input class="input" bind:value={s.labProfile.phone} /></Field>
				<Field label="WhatsApp"><input class="input" bind:value={s.labProfile.whatsapp} /></Field>
				<Field label="Results email"><input class="input" type="email" bind:value={s.labProfile.email} /></Field>
				<Field label="Operations notification email" hint="Receives payment confirmations"><input class="input" type="email" bind:value={s.labProfile.notificationEmail} /></Field>
				<Field label="MLSCN laboratory licence" class="sm:col-span-2"><input class="input mono" bind:value={s.labProfile.mlscnLicense} /></Field>
			</div>
			<button class="btn btn-primary mt-5" disabled={busy === 'labProfile'}>Save profile</button>
		</form>
		<form class="card card-pad" onsubmit={(e) => (e.preventDefault(), save('billing'))}>
			<p class="section-title flex items-center gap-2"><Receipt size={18} class="text-emerald-500" /> Billing</p>
			<div class="mt-4 grid gap-4 sm:grid-cols-2">
				<Field label="Invoice due (days)"><input class="input" type="number" min="0" bind:value={s.billing.invoiceDueDays} /></Field>
				<Field label="Bank name"><input class="input" bind:value={s.billing.bankName} /></Field>
				<Field label="Account number"><input class="input mono" bind:value={s.billing.accountNumber} /></Field>
				<Field label="Account name" class="sm:col-span-2"><input class="input" bind:value={s.billing.accountName} /></Field>
			</div>
			<label class="mt-4 flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm">
				<input type="checkbox" class="mt-1" bind:checked={s.billing.requirePaymentBeforeProcessing} />
				<span><b>Require payment before sample collection</b><span class="block text-xs text-slate-500">STAT requests, clinic post-paid accounts and manager overrides are exempt.</span></span>
			</label>
			<button class="btn btn-primary mt-5" disabled={busy === 'billing'}>Save billing</button>
		</form>
		<form class="card card-pad" onsubmit={(e) => (e.preventDefault(), save('delivery'))}>
			<p class="section-title flex items-center gap-2"><Send size={18} class="text-violet-500" /> Result delivery</p>
			<div class="mt-4 space-y-3 text-sm">
				<label class="flex items-start gap-3"><input type="checkbox" class="mt-1" bind:checked={s.delivery.autoDeliverOnCertify} /><span><b>Deliver automatically on certification</b><span class="block text-xs text-slate-500">Send the report to the clinic dashboard and the patient as soon as it is certified.</span></span></label>
				<label class="flex items-center gap-3"><input type="checkbox" bind:checked={s.delivery.sendWhatsapp} /> Send result copies to patient WhatsApp</label>
				<label class="flex items-center gap-3"><input type="checkbox" bind:checked={s.delivery.sendEmail} /> Send result copies by email (patient & clinic)</label>
			</div>
			<button class="btn btn-primary mt-5" disabled={busy === 'delivery'}>Save delivery</button>
		</form>
		{#if viewer().role === 'super_admin'}
			<form class="card card-pad" onsubmit={(e) => (e.preventDefault(), save('security'))}>
				<p class="section-title flex items-center gap-2"><ShieldCheck size={18} class="text-rose-500" /> Sign-in security</p>
				<label class="mt-4 flex items-start gap-3 text-sm">
					<input type="checkbox" class="mt-1" bind:checked={s.security.requireTwoFactor} />
					<span><b>Require two-step sign-in for sensitive roles</b><span class="block text-xs text-slate-500">Administrators, lab certifiers, the Medical Director and NHIS officers must set up an authenticator app before they can continue. Turning this off lowers protection for patient records.</span></span>
				</label>
				<p class="mt-3 text-xs text-slate-500">Sign-in always locks for 15 minutes after 5 wrong passwords or codes.</p>
				<button class="btn btn-primary mt-5" disabled={busy === 'security'}>Save security</button>
			</form>
		{/if}
	</div>
{/if}
