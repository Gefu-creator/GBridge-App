<script lang="ts">
	import { Building, Check, FileBadge, Handshake, Phone } from '@lucide/svelte';
	import Field from '../ui/Field.svelte';
	import type { ClinicInput } from '#lib/forms.ts';
	import { BILLING_MODES, CLINIC_TIERS, FACILITY_TYPES, NIGERIAN_STATES, OWNERSHIP, REGISTRATION_BODIES } from '#convex/lib/constants.ts';

	let {
		value = $bindable(),
		mode,
		busy = false,
		onsubmit
	}: { value: ClinicInput; mode: 'onboard' | 'apply' | 'edit'; busy?: boolean; onsubmit: () => void } = $props();

	const steps = $derived([
		{ id: 0, label: 'Facility', icon: Building },
		{ id: 1, label: 'Registration', icon: FileBadge },
		{ id: 2, label: 'Contacts', icon: Phone },
		...(mode === 'edit' ? [] : [{ id: 3, label: mode === 'apply' ? 'Submit' : 'Partnership & access', icon: Handshake }])
	]);
	let step = $state(0);
	let formEl: HTMLFormElement;

	function next(e: SubmitEvent) {
		e.preventDefault();
		if (step < steps.length - 1) step++;
		else onsubmit();
	}
</script>

<div class="card overflow-hidden">
	<div class="flex overflow-x-auto border-b border-slate-100 bg-slate-50/60">
		{#each steps as s (s.id)}
			{const Icon = $derived(s.icon)}
			<button type="button" class="flex flex-1 items-center justify-center gap-2 px-4 py-4 text-sm font-semibold whitespace-nowrap transition {step === s.id ? 'bg-white text-brand-700 shadow-[inset_0_-2px_0] shadow-brand-500' : step > s.id ? 'text-emerald-600' : 'text-slate-400'}" onclick={() => s.id < step && (step = s.id)}>
				<span class="grid size-7 place-items-center rounded-full {step > s.id ? 'bg-emerald-100' : step === s.id ? 'bg-brand-100' : 'bg-slate-100'}">{#if step > s.id}<Check size={14} />{:else}<Icon size={14} />{/if}</span>
				{s.label}
			</button>
		{/each}
	</div>
	<form class="p-6" bind:this={formEl} onsubmit={next}>
		{#if step === 0}
			<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				<Field label="Registered facility name" required class="sm:col-span-2"><input class="input" bind:value={value.name} required minlength="3" /></Field>
				<Field label="Facility type" required><select class="input" bind:value={value.facilityType} required><option value="" disabled>Select</option>{#each FACILITY_TYPES as t (t)}<option>{t}</option>{/each}</select></Field>
				<Field label="Ownership"><select class="input" bind:value={value.ownership}><option value="">—</option>{#each OWNERSHIP as t (t)}<option>{t}</option>{/each}</select></Field>
				<Field label="Bed capacity"><input class="input" type="number" min="0" bind:value={value.bedCapacity} /></Field>
				<Field label="State" required><select class="input" bind:value={value.state} required><option value="" disabled>Select</option>{#each NIGERIAN_STATES as s (s)}<option>{s}</option>{/each}</select></Field>
				<Field label="Street address" required class="sm:col-span-2"><input class="input" bind:value={value.address} required /></Field>
				<Field label="City / Town"><input class="input" bind:value={value.city} /></Field>
				<Field label="LGA"><input class="input" bind:value={value.lga} /></Field>
			</div>
		{:else if step === 1}
			<div class="mb-4 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">All statutory registration details are mandatory. GBridge verifies them with the issuing council before activating referrals.</div>
			<div class="grid gap-4 sm:grid-cols-2">
				<Field label="Registering authority / council" required class="sm:col-span-2"><select class="input" bind:value={value.registrationBody} required><option value="" disabled>Select</option>{#each REGISTRATION_BODIES as b (b)}<option>{b}</option>{/each}</select></Field>
				<Field label="Facility registration / licence number" required><input class="input" bind:value={value.registrationNumber} required placeholder="e.g. HEFAMAA/LAG/2024/0123" /></Field>
				<Field label="Licence expiry date"><input class="input" type="date" bind:value={value.registrationExpiry} /></Field>
				<Field label="CAC registration number" hint="RC / BN number"><input class="input" bind:value={value.cacNumber} /></Field>
				<div></div>
				<Field label="Medical Director (full name)" required><input class="input" bind:value={value.medicalDirector} required placeholder="Dr. …" /></Field>
				<Field label="Medical Director MDCN folio / licence no." required><input class="input" bind:value={value.medicalDirectorLicense} required placeholder="MDCN/…" /></Field>
			</div>
		{:else if step === 2}
			<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				<Field label="Official email" required hint="Results & invoices are copied here"><input class="input" type="email" bind:value={value.email} required /></Field>
				<Field label="Phone" required><input class="input" type="tel" bind:value={value.phone} required /></Field>
				<Field label="WhatsApp"><input class="input" type="tel" bind:value={value.whatsapp} /></Field>
				<Field label="Contact person" required><input class="input" bind:value={value.contactPerson} required /></Field>
				<Field label="Contact person role"><input class="input" bind:value={value.contactPersonRole} placeholder="Administrator" /></Field>
				<Field label="Contact person phone"><input class="input" type="tel" bind:value={value.contactPersonPhone} /></Field>
			</div>
		{:else if step === 3 && mode === 'onboard'}
			<div class="grid gap-6 lg:grid-cols-2">
				<div class="space-y-4">
					<p class="text-xs font-bold tracking-widest text-brand-600 uppercase">Partnership terms</p>
					<Field label="Partner tier"><select class="input" bind:value={value.tier}>{#each Object.entries(CLINIC_TIERS) as [k, v] (k)}<option value={k}>{v}</option>{/each}</select></Field>
					<Field label="Billing mode"><select class="input" bind:value={value.billingMode}>{#each Object.entries(BILLING_MODES) as [k, v] (k)}<option value={k}>{v}</option>{/each}</select></Field>
					<div>
						<span class="label">Default partner discount (all tests)</span>
						<div class="flex gap-2">
							<select class="input w-32" bind:value={value.defaultDiscountType}><option value="percent">% off</option><option value="amount">₦ off</option></select>
							<input class="input" type="number" min="0" step="any" bind:value={value.defaultDiscountValue} placeholder="e.g. 10" />
						</div>
						<p class="hint">Add test-specific and combined-tests rules after onboarding.</p>
					</div>
					<Field label="Internal notes"><textarea class="input" bind:value={value.notes}></textarea></Field>
				</div>
				<div class="space-y-4">
					<p class="text-xs font-bold tracking-widest text-brand-600 uppercase">Clinic administrator login</p>
					<Field label="Full name" required><input class="input" bind:value={value.adminName} required /></Field>
					<Field label="Login email" required><input class="input" type="email" bind:value={value.adminEmail} required /></Field>
					<Field label="Phone / WhatsApp"><input class="input" type="tel" bind:value={value.adminPhone} /></Field>
					<label class="flex items-start gap-3 rounded-xl bg-brand-50 p-3 text-sm text-navy-900"><input type="checkbox" class="mt-0.5 accent-brand-600" bind:checked={value.sendCredentials} /> Email & WhatsApp the login details to the clinic administrator</label>
				</div>
			</div>
		{:else if step === 3 && mode === 'apply'}
			<Field label="Tell us about your referral needs"><textarea class="input" rows="4" bind:value={value.message} placeholder="Typical monthly referrals, tests you need most, preferred billing…"></textarea></Field>
			<p class="mt-4 text-sm text-slate-500">By submitting you confirm the details are accurate. Our partnerships team verifies your registration and sends dashboard credentials within 2 working days.</p>
		{/if}
		<div class="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
			<button type="button" class="btn btn-outline" disabled={step === 0} onclick={() => step--}>Back</button>
			<button class="btn btn-primary" disabled={busy}>
				{step < steps.length - 1 ? 'Continue' : busy ? 'Saving…' : mode === 'onboard' ? 'Onboard clinic & create login' : mode === 'apply' ? 'Submit application' : 'Save changes'}
			</button>
		</div>
	</form>
</div>
