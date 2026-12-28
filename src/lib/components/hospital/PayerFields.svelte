<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { ShieldCheck, ShieldX } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { PAYERS, type Payer } from '#convex/lib/hospital.ts';
	import Field from '../ui/Field.svelte';

	/** Payer + NHIS/HMO enrolment selector shared by every hospital form. */
	let { patientId, payer = $bindable<Payer>('self'), enrolmentId = $bindable('') }: { patientId: string | null | undefined; payer?: Payer; enrolmentId?: string } = $props();
	const enrolments = useQuery(api.hospital.nhis.forPatient, () => (patientId ? { token: tok(), patientId: patientId as Id<'patients'> } : 'skip'));
	const rows = $derived(enrolments.data ?? []);
	const chosen = $derived(rows.find((e) => e._id === enrolmentId));

	// Default to the patient's live cover when they have one.
	let autoFor = '';
	$effect(() => {
		if (!patientId || !enrolments.data || autoFor === patientId) return;
		autoFor = patientId;
		const live = enrolments.data.find((e) => e.live);
		if (live) {
			enrolmentId = live._id;
			payer = live.hmoCode === 'NHIA' || live.scheme.includes('Basic Health') ? 'nhis' : 'hmo';
		} else {
			enrolmentId = '';
			payer = 'self';
		}
	});
</script>

<div class="grid gap-4 sm:grid-cols-2">
	<Field label="Payer" required>
		<select class="input select" bind:value={payer}>
			{#each Object.entries(PAYERS) as [k, l] (k)}<option value={k}>{l}</option>{/each}
		</select>
	</Field>
	{#if payer === 'nhis' || payer === 'hmo'}
		<Field label="Insurance enrolment" required hint={rows.length ? undefined : 'No enrolment on file. Register one on the NHIS desk.'}>
			<select class="input select" bind:value={enrolmentId} required>
				<option value="">Select enrolment…</option>
				{#each rows as e (e._id)}<option value={e._id} disabled={!e.live}>{e.enroleeNo} · {e.hmoName} — {e.planName}{e.live ? '' : ` (${e.status === 'active' ? 'expired' : e.status})`}</option>{/each}
			</select>
		</Field>
	{/if}
</div>
{#if (payer === 'nhis' || payer === 'hmo') && chosen}
	<p class="mt-2 flex items-center gap-2 text-xs {chosen.live ? 'text-emerald-700' : 'text-rose-600'}">
		{#if chosen.live}<ShieldCheck size={14} /> Eligible today · cover to {chosen.validTo}{:else}<ShieldX size={14} /> Not eligible — {chosen.status}, valid to {chosen.validTo}{/if}
	</p>
{/if}
