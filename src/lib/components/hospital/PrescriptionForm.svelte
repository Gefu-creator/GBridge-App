<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { ChevronDown, Plus } from '@lucide/svelte';
	import { slide } from 'svelte/transition';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { age, naira } from '#lib/utils/format.ts';
	import { FREQUENCIES, FREQ_PER_DAY, ROUTES, type Payer } from '#convex/lib/hospital.ts';
	import Field from '../ui/Field.svelte';
	import PatientPicker, { type PickedPatient } from '../domain/PatientPicker.svelte';
	import PayerFields from './PayerFields.svelte';
	import NewPatientModal from './NewPatientModal.svelte';

	/**
	 * New prescription, laid out like the EHR screen: patient information,
	 * medications (add / remove), additional notes. When opened from a visit
	 * or admission the patient and payer are fixed.
	 */
	let {
		patient = null,
		visitId,
		admissionId,
		oncancel,
		ondone
	}: { patient?: PickedPatient | null; visitId?: string; admissionId?: string; oncancel?: () => void; ondone?: (id: string) => void } = $props();

	const client = useConvexClient();
	const formulary = useQuery(api.hospital.pharmacy.formulary, () => ({ token: tok() }));
	// svelte-ignore state_referenced_locally
	let picked = $state<PickedPatient | null>(patient);
	const fixed = $derived(!!(visitId || admissionId));
	let payer = $state<Payer>('self');
	let enrolmentId = $state('');
	let newOpen = $state(false);
	type Line = { drugId: string; dosage: string; frequency: string; route: string; days: number | ''; quantity: number | ''; touched: boolean };
	const blank = (): Line => ({ drugId: '', dosage: '', frequency: '', route: 'Oral (PO)', days: '', quantity: '', touched: false });
	let lines = $state<Line[]>([blank()]);
	let notes = $state('');
	let open = $state({ patient: true, meds: true, notes: false });
	let busy = $state(false);

	const drug = (id: string) => formulary.data?.find((d) => d._id === id);
	function suggest(l: Line) {
		if (l.touched || !l.frequency || !l.days) return;
		const per = FREQ_PER_DAY[l.frequency] ?? 1;
		const d = drug(l.drugId);
		l.quantity = d && ['Bottles', 'Tubes', 'Bags'].includes(d.unit) ? 1 : Math.ceil(per * Number(l.days));
	}
	const total = $derived(lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (drug(l.drugId)?.unitPrice ?? 0), 0));

	async function save() {
		if (!picked) return toast.error('Select the patient first.');
		busy = true;
		try {
			const res = await client.mutation(api.hospital.pharmacy.prescribe, {
				token: tok(),
				patientId: picked._id as Id<'patients'>,
				visitId: visitId as Id<'visits'> | undefined,
				admissionId: admissionId as Id<'admissions'> | undefined,
				items: lines.map((l) => ({ drugId: (l.drugId || undefined) as Id<'drugs'> | undefined, dosage: l.dosage, frequency: l.frequency, route: l.route, days: Number(l.days), quantity: Number(l.quantity) })),
				notes: notes || undefined,
				payer: fixed ? undefined : payer,
				enrolmentId: fixed || payer === 'self' || payer === 'corporate' ? undefined : ((enrolmentId || undefined) as Id<'enrolments'> | undefined)
			});
			toast.success('Prescription sent to pharmacy', res.rxNo);
			lines = [blank()];
			notes = '';
			ondone?.(res.id);
		} catch (e) {
			toast.error(e);
		} finally {
			busy = false;
		}
	}
</script>

{#snippet head(key: 'patient' | 'meds' | 'notes', title: string)}
	<button type="button" class="flex w-full items-center justify-between px-5 py-4 text-left" onclick={() => (open[key] = !open[key])}>
		<span class="section-title">{title}</span><ChevronDown size={18} class="text-slate-400 transition {open[key] ? 'rotate-180' : ''}" />
	</button>
{/snippet}

<div class="space-y-4">
	<section class="card">
		{@render head('patient', 'Patient Information')}
		{#if open.patient}
			<div class="space-y-4 px-5 pb-5" transition:slide={{ duration: 150 }}>
				{#if !fixed}<PatientPicker bind:value={picked} onnew={() => (newOpen = true)} />{/if}
				<div class="grid gap-3 sm:grid-cols-3">
					<input class="input" disabled placeholder="G-Number" value={picked?.patientNo ?? ''} />
					<input class="input" disabled placeholder="Patient Name" value={picked?.name ?? ''} />
					<input class="input" disabled placeholder="Email Address" value={picked?.email ?? ''} />
					<input class="input" disabled placeholder="+234" value={picked?.phone ?? ''} />
					<input class="input" disabled placeholder="Gender" value={picked?.gender ?? ''} />
					<input class="input" disabled placeholder="Date of Birth" value={picked ? `${picked.dob} (${age(picked.dob)})` : ''} />
				</div>
				{#if !fixed && picked}<PayerFields patientId={picked._id} bind:payer bind:enrolmentId />{/if}
			</div>
		{/if}
	</section>

	<section class="card">
		{@render head('meds', 'Add Medications')}
		{#if open.meds}
			<div class="space-y-5 px-5 pb-5" transition:slide={{ duration: 150 }}>
				{#each lines as l, i (i)}
					<div class="space-y-3 rounded-2xl border border-slate-100 p-4">
						<p class="text-right text-sm font-semibold text-slate-700">Medication {i + 1}{#if lines.length > 1} — <button type="button" class="text-rose-600" onclick={() => lines.splice(i, 1)}>(Remove)</button>{/if}</p>
						<div class="grid gap-3 md:grid-cols-3">
							<select class="input select" bind:value={l.drugId} onchange={() => suggest(l)} aria-label="Medication name">
								<option value="">Select Medication Name</option>
								{#each formulary.data ?? [] as d (d._id)}<option value={d._id} disabled={d.quantity <= 0}>{d.name} · {naira(d.unitPrice, 0)}/{d.unit.replace(/s$/, '').toLowerCase()}{d.quantity <= 0 ? ' (out of stock)' : ''}{d.nhisCovered ? '' : ' · not NHIS'}</option>{/each}
							</select>
							<select class="input select" bind:value={l.frequency} onchange={() => suggest(l)} aria-label="Frequency">
								<option value="">Frequency</option>
								{#each Object.entries(FREQUENCIES) as [k, f] (k)}<option value={k}>{f}</option>{/each}
							</select>
							<input class="input" placeholder="Dosage (e.g. 500mg, 10ml)" bind:value={l.dosage} aria-label="Dosage" />
							<select class="input select" bind:value={l.route} aria-label="Route of administration">
								<option value="">Route Of Administration</option>
								{#each ROUTES as r (r)}<option>{r}</option>{/each}
							</select>
							<input class="input" type="number" min="1" placeholder="Number of Days" bind:value={l.days} oninput={() => suggest(l)} aria-label="Number of days" />
							<input class="input" type="number" min="1" placeholder="Quantity to dispense" bind:value={l.quantity} oninput={() => (l.touched = true)} aria-label="Quantity" />
						</div>
						{#if drug(l.drugId)}<p class="text-xs text-slate-500">{drug(l.drugId)?.genericName} · {drug(l.drugId)?.form} · {drug(l.drugId)?.quantity} {drug(l.drugId)?.unit.toLowerCase()} in stock</p>{/if}
					</div>
				{/each}
				<div class="flex items-center justify-between">
					<p class="text-sm text-slate-500">Estimated cost <b class="text-slate-800">{naira(total)}</b></p>
					<button type="button" class="text-sm font-semibold text-brand-600" onclick={() => lines.push(blank())}><Plus size={14} class="inline" /> Add Another Medication</button>
				</div>
			</div>
		{/if}
	</section>

	<section class="card">
		{@render head('notes', 'Additional Notes')}
		{#if open.notes}
			<div class="px-5 pb-5" transition:slide={{ duration: 150 }}>
				<Field label="Notes for the pharmacist / patient"><textarea class="input" bind:value={notes} placeholder="e.g. Take after meals. Avoid alcohol."></textarea></Field>
			</div>
		{/if}
	</section>

	<div class="flex justify-end gap-3">
		{#if oncancel}<button type="button" class="btn btn-outline" onclick={oncancel}>Cancel</button>{/if}
		<button type="button" class="btn btn-primary min-w-28" disabled={busy || !picked} onclick={save}>Save</button>
	</div>
</div>

<NewPatientModal bind:open={newOpen} oncreated={(p) => (picked = p)} />
