<script lang="ts">
	import Field from '../ui/Field.svelte';
	import { BLOOD_GROUPS, GENDERS, GENOTYPES, MARITAL_STATUS, NIGERIAN_STATES, RELATIONSHIPS } from '#convex/lib/constants.ts';
	import { todayISO } from '#lib/utils/format.ts';
	import type { PatientInput } from '#lib/forms.ts';

	let { value = $bindable(), compact = false }: { value: PatientInput; compact?: boolean } = $props();
	let sameWhatsapp = $state(!value.whatsapp || value.whatsapp === value.phone);
	$effect(() => {
		if (sameWhatsapp) value.whatsapp = value.phone;
	});
</script>

<div class="space-y-6">
	<section>
		<p class="mb-3 text-xs font-bold tracking-widest text-brand-600 uppercase">Identity</p>
		<div class="grid gap-4 sm:grid-cols-3">
			<Field label="First name" required><input class="input" bind:value={value.firstName} required autocomplete="off" /></Field>
			<Field label="Last name (Surname)" required><input class="input" bind:value={value.lastName} required autocomplete="off" /></Field>
			<Field label="Other names"><input class="input" bind:value={value.otherNames} autocomplete="off" /></Field>
			<Field label="Sex" required>
				<select class="input" bind:value={value.gender} required><option value="" disabled>Select</option>{#each GENDERS as g (g)}<option>{g}</option>{/each}</select>
			</Field>
			<Field label="Date of birth" required><input class="input" type="date" max={todayISO()} bind:value={value.dob} required /></Field>
			{#if !compact}
				<Field label="Marital status"><select class="input" bind:value={value.maritalStatus}><option value="">—</option>{#each MARITAL_STATUS as m (m)}<option>{m}</option>{/each}</select></Field>
			{/if}
		</div>
	</section>
	<section>
		<p class="mb-3 text-xs font-bold tracking-widest text-brand-600 uppercase">Contact & delivery of results</p>
		<div class="grid gap-4 sm:grid-cols-3">
			<Field label="Phone number" required><input class="input" type="tel" placeholder="+234…" bind:value={value.phone} required /></Field>
			<Field label="WhatsApp number" hint="Results & invoices are sent here">
				<input class="input" type="tel" bind:value={value.whatsapp} disabled={sameWhatsapp} />
				<span class="mt-1.5 flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" bind:checked={sameWhatsapp} class="accent-brand-500" /> Same as phone</span>
			</Field>
			<Field label="Email address" hint="Invoices, receipts & PDF reports"><input class="input" type="email" bind:value={value.email} /></Field>
			<Field label="Residential address" class="sm:col-span-2"><input class="input" bind:value={value.address} /></Field>
			<Field label="State"><select class="input" bind:value={value.state}><option value="">—</option>{#each NIGERIAN_STATES as s (s)}<option>{s}</option>{/each}</select></Field>
		</div>
		<label class="mt-4 flex items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3 text-sm text-emerald-900">
			<input type="checkbox" class="mt-0.5 accent-emerald-600" bind:checked={value.consentToMessaging} />
			<span>Patient consents to receive invoices, payment receipts and certified results on WhatsApp and email (NDPA 2023 compliant consent).</span>
		</label>
	</section>
	{#if !compact}
		<section>
			<p class="mb-3 text-xs font-bold tracking-widest text-brand-600 uppercase">Medical background</p>
			<div class="grid gap-4 sm:grid-cols-3">
				<Field label="Blood group"><select class="input" bind:value={value.bloodGroup}><option value="">—</option>{#each BLOOD_GROUPS as b (b)}<option>{b}</option>{/each}</select></Field>
				<Field label="Genotype"><select class="input" bind:value={value.genotype}><option value="">—</option>{#each GENOTYPES as g (g)}<option>{g}</option>{/each}</select></Field>
				<Field label="Occupation"><input class="input" bind:value={value.occupation} /></Field>
				<Field label="Known allergies" class="sm:col-span-1"><input class="input" placeholder="e.g. Penicillin" bind:value={value.allergies} /></Field>
				<Field label="Chronic conditions" class="sm:col-span-2"><input class="input" placeholder="e.g. Hypertension, Diabetes" bind:value={value.chronicConditions} /></Field>
			</div>
		</section>
		<section>
			<p class="mb-3 text-xs font-bold tracking-widest text-brand-600 uppercase">Next of kin</p>
			<div class="grid gap-4 sm:grid-cols-3">
				<Field label="Full name"><input class="input" bind:value={value.nokName} /></Field>
				<Field label="Phone"><input class="input" type="tel" bind:value={value.nokPhone} /></Field>
				<Field label="Relationship"><select class="input" bind:value={value.nokRelationship}><option value="">—</option>{#each RELATIONSHIPS as r (r)}<option>{r}</option>{/each}</select></Field>
			</div>
		</section>
	{/if}
</div>
