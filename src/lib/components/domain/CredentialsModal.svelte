<script lang="ts">
	import { Copy, KeyRound, Mail, MessageCircle } from '@lucide/svelte';
	import Modal from '../ui/Modal.svelte';
	import { copy, waLink } from '#lib/utils/format.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';

	let {
		open = $bindable(false),
		account,
		name,
		phone,
		title = 'Login credentials created'
	}: { open?: boolean; account: { email: string; password: string } | null; name: string; phone?: string; title?: string } = $props();

	const message = $derived(
		account
			? `Hello ${name}, your GBridge Diagnostics dashboard is ready.\nSign in: ${location.origin}/login\nEmail: ${account.email}\nTemporary password: ${account.password}\nYou'll set a new password at first sign-in.`
			: ''
	);
</script>

<Modal bind:open {title} subtitle="Share these details securely. The temporary password is shown only once." size="sm">
	{#if account}
		<div class="space-y-3">
			<div class="rounded-2xl bg-gradient-to-br from-navy-900 to-brand-700 p-5 text-white">
				<div class="flex items-center gap-2 text-xs font-semibold text-sky-200 uppercase"><KeyRound size={14} /> Dashboard access</div>
				<p class="mt-3 text-xs text-white/60">Email / username</p>
				<p class="font-mono text-sm font-semibold">{account.email}</p>
				<p class="mt-3 text-xs text-white/60">Temporary password</p>
				<p class="font-mono text-lg font-bold tracking-wider">{account.password}</p>
			</div>
			<p class="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800"><Mail size={12} class="mr-1 inline" /> A copy was queued to {account.email}.</p>
			<div class="grid grid-cols-2 gap-2">
				<button class="btn btn-outline" onclick={() => copy(message).then(() => toast.success('Copied to clipboard'))}><Copy size={16} /> Copy</button>
				{#if phone}
					<a class="btn btn-success" href={waLink(phone, message)} target="_blank" rel="noopener"><MessageCircle size={16} /> WhatsApp</a>
				{:else}
					<a class="btn btn-outline" href="mailto:{account.email}?subject=GBridge%20dashboard%20access&body={encodeURIComponent(message)}"><Mail size={16} /> Email</a>
				{/if}
			</div>
		</div>
	{/if}
	{#snippet footer()}<button class="btn btn-navy" onclick={() => (open = false)}>Done</button>{/snippet}
</Modal>
