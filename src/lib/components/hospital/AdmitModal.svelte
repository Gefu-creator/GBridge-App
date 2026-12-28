<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { naira } from '#lib/utils/format.ts';
	import { DIAGNOSES, type Payer } from '#convex/lib/hospital.ts';
	import Modal from '../ui/Modal.svelte';
	import Field from '../ui/Field.svelte';
	import PayerFields from './PayerFields.svelte';

	let {
		open = $bindable(false),
		patientId,
		patientName,
		visitId,
		diagnosis = '',
		payer: initialPayer = 'self',
		enrolmentId: initialEnrolment = ''
	}: { open?: boolean; patientId: string; patientName: string; visitId?: string; diagnosis?: string; payer?: Payer; enrolmentId?: string } = $props();

	const client = useConvexClient();
	const beds = useQuery(api.hospital.ipd.bedsAvailable, () => (open ? { token: tok() } : 'skip'));
	const doctors = useQuery(api.hospital.common.staff, () => (open ? { token: tok(), role: 'doctor' } : 'skip'));
	// svelte-ignore state_referenced_locally
	let payer = $state<Payer>(initialPayer);
	// svelte-ignore state_referenced_locally
	let enrolmentId = $state(initialEnrolment);
	const pas = useQuery(api.hospital.nhis.usablePA, () => (open && enrolmentId && payer !== 'self' ? { token: tok(), enrolmentId: enrolmentId as Id<'enrolments'> } : 'skip'));
	// svelte-ignore state_referenced_locally
	let form = $state({ bedId: '', doctorId: '', reason: '', diagnosis, paCode: '' });
	let busy = $state(false);
	const wards = $derived([...new Set((beds.data ?? []).map((b) => b.wardName))]);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			const id = await client.mutation(api.hospital.ipd.admit, {
				token: tok(),
				patientId: patientId as Id<'patients'>,
				visitId: visitId as Id<'visits'> | undefined,
				bedId: form.bedId as Id<'beds'>,
				doctorId: (form.doctorId || undefined) as Id<'users'> | undefined,
				reason: form.reason,
				diagnosis: form.diagnosis || undefined,
				payer,
				enrolmentId: payer === 'nhis' || payer === 'hmo' ? ((enrolmentId || undefined) as Id<'enrolments'> | undefined) : undefined,
				paCode: form.paCode || undefined
			});
			toast.success('Patient admitted');
			open = false;
			goto(`/hospital/ipd/${id}`);
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<Modal bind:open title="Admit {patientName}" subtitle="Assign a bed. Bed days and nursing care are billed at discharge." size="lg">
	<form id="admit" class="space-y-5" onsubmit={submit}>
		<div class="grid gap-4 sm:grid-cols-2">
			<Field label="Ward & bed" required>
				<select class="input select" bind:value={form.bedId} required>
					<option value="">Select an available bed…</option>
					{#each wards as w (w)}
						<optgroup label={w}>
							{#each (beds.data ?? []).filter((b) => b.wardName === w) as b (b._id)}<option value={b._id}>{b.label} · {naira(b.dailyRate, 0)}/day</option>{/each}
						</optgroup>
					{/each}
				</select>
			</Field>
			<Field label="Admitting doctor"><select class="input select" bind:value={form.doctorId}><option value="">Me</option>{#each doctors.data ?? [] as d (d._id)}<option value={d._id}>{d.name}</option>{/each}</select></Field>
		</div>
		<Field label="Reason for admission" required><input class="input" bind:value={form.reason} required placeholder="e.g. Severe malaria with vomiting" /></Field>
		<Field label="Admission diagnosis">
			<input class="input" list="adm-dx" bind:value={form.diagnosis} />
			<datalist id="adm-dx">{#each DIAGNOSES as d (d)}<option value={d}></option>{/each}</datalist>
		</Field>
		<PayerFields {patientId} bind:payer bind:enrolmentId />
		{#if payer === 'nhis' || payer === 'hmo'}
			<Field label="Pre-authorisation (PA) code" required hint="Insured admissions need an approved PA code from the HMO.">
				{#if pas.data?.length}
					<select class="input select" bind:value={form.paCode}><option value="">Select approved PA…</option>{#each pas.data as p (p._id)}<option value={p.code}>{p.code} · {p.service} · {naira(p.approvedAmount ?? 0, 0)}</option>{/each}</select>
				{:else}
					<input class="input" bind:value={form.paCode} placeholder="Enter the PA code from the HMO" />
					<p class="hint">No approved PA on file. <a class="font-semibold text-brand-600" href="/hospital/nhis/preauth?new=1&enrolment={enrolmentId}">Request one on the NHIS desk →</a></p>
				{/if}
			</Field>
		{/if}
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button><button class="btn btn-primary" form="admit" disabled={busy}>Admit patient</button>{/snippet}
</Modal>
