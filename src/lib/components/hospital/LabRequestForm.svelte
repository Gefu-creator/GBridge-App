<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { naira } from '#lib/utils/format.ts';
	import { testPrice } from '#convex/lib/pricing.ts';
	import { PRIORITIES } from '#convex/lib/constants.ts';
	import { DIAGNOSES, type Payer } from '#convex/lib/hospital.ts';
	import Field from '../ui/Field.svelte';
	import TestPicker from '../domain/TestPicker.svelte';
	import PatientPicker, { type PickedPatient } from '../domain/PatientPicker.svelte';
	import PayerFields from './PayerFields.svelte';
	import NewPatientModal from './NewPatientModal.svelte';

	/** Lab test request from the hospital to the GBridge lab (charged to the hospital bill). */
	let {
		patient = null,
		visitId,
		admissionId,
		diagnosis = '',
		oncancel,
		ondone
	}: { patient?: PickedPatient | null; visitId?: string; admissionId?: string; diagnosis?: string; oncancel?: () => void; ondone?: (orderId: string) => void } = $props();

	const client = useConvexClient();
	const viewer = useViewer();
	const tests = useQuery(api.catalog.list, () => ({}));
	const doctors = useQuery(api.hospital.common.staff, () => ({ token: tok(), role: 'doctor' }));
	// svelte-ignore state_referenced_locally
	let picked = $state<PickedPatient | null>(patient);
	const fixed = $derived(!!(visitId || admissionId));
	let requestedBy = $state(viewer().role === 'doctor' ? viewer()._id : '');
	let visiting = $state({ fullName: '', licenseNo: '', phone: '' });
	let selected = $state<string[]>([]);
	let priority = $state<'routine' | 'urgent' | 'stat'>('routine');
	let notes = $state('');
	// svelte-ignore state_referenced_locally
	let dx = $state(diagnosis);
	let payer = $state<Payer>('self');
	let enrolmentId = $state('');
	let newOpen = $state(false);
	let busy = $state(false);
	const total = $derived((tests.data ?? []).filter((t) => selected.includes(t._id)).reduce((s, t) => s + testPrice(t).net, 0));

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!picked) return toast.error('Select the patient.');
		if (!selected.length) return toast.error('Select at least one test.');
		busy = true;
		try {
			const res = await client.mutation(api.hospital.labs.request, {
				token: tok(),
				patientId: picked._id as Id<'patients'>,
				testIds: selected as Id<'tests'>[],
				visitId: visitId as Id<'visits'> | undefined,
				admissionId: admissionId as Id<'admissions'> | undefined,
				requestedById: requestedBy && requestedBy !== 'visiting' ? (requestedBy as Id<'users'>) : undefined,
				visitingDoctor: requestedBy === 'visiting' ? { fullName: visiting.fullName, licenseNo: visiting.licenseNo, phone: visiting.phone || undefined } : undefined,
				priority,
				notes: notes || undefined,
				diagnosis: dx || undefined,
				payer: fixed ? undefined : payer,
				enrolmentId: fixed || payer === 'self' || payer === 'corporate' ? undefined : ((enrolmentId || undefined) as Id<'enrolments'> | undefined)
			});
			toast.success('Request sent to the GBridge lab', res.orderNo);
			selected = [];
			notes = '';
			ondone?.(res.orderId);
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<form class="space-y-5" onsubmit={submit}>
	{#if !fixed}
		<Field label="Patient" required><PatientPicker bind:value={picked} onnew={() => (newOpen = true)} /></Field>
	{/if}
	<div class="grid gap-4 md:grid-cols-2">
		<Field label="Requested by" required>
			<select class="input select" bind:value={requestedBy} required>
				<option value="">Select doctor…</option>
				{#each doctors.data ?? [] as d (d._id)}<option value={d._id}>{d.name}{d.specialty ? ` · ${d.specialty}` : ''}</option>{/each}
				<option value="visiting">Visiting doctor (not on staff)</option>
			</select>
		</Field>
		<Field label="Priority" required>
			<select class="input select" bind:value={priority}>{#each Object.entries(PRIORITIES) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select>
		</Field>
	</div>
	{#if requestedBy === 'visiting'}
		<div class="grid gap-4 rounded-2xl bg-slate-50 p-4 md:grid-cols-3">
			<Field label="Doctor’s full name" required><input class="input" bind:value={visiting.fullName} required /></Field>
			<Field label="MDCN licence no." required><input class="input" bind:value={visiting.licenseNo} required /></Field>
			<Field label="Phone"><input class="input" bind:value={visiting.phone} /></Field>
		</div>
	{/if}
	<Field label="Test type(s)" required>
		<TestPicker tests={tests.data ?? []} bind:selected />
	</Field>
	<div class="grid gap-4 md:grid-cols-2">
		<Field label="Provisional diagnosis">
			<input class="input" list="dx-list" bind:value={dx} placeholder="Search ICD-10 or type" />
			<datalist id="dx-list">{#each DIAGNOSES as d (d)}<option value={d}></option>{/each}</datalist>
		</Field>
		{#if !fixed && picked}<div class="md:col-span-1"><PayerFields patientId={picked._id} bind:payer bind:enrolmentId /></div>{/if}
	</div>
	<Field label="Notes"><textarea class="input" bind:value={notes} placeholder="Clinical notes for the lab"></textarea></Field>
	<div class="flex flex-wrap items-center justify-between gap-3">
		<p class="text-sm text-slate-500">{selected.length} test(s) · <b class="text-slate-800">{naira(total)}</b> to the hospital bill</p>
		<div class="flex gap-3">
			{#if oncancel}<button type="button" class="btn btn-outline" onclick={oncancel}>Cancel</button>{/if}
			<button class="btn btn-primary" disabled={busy}>Submit Request</button>
		</div>
	</div>
</form>

<NewPatientModal bind:open={newOpen} oncreated={(p) => (picked = p)} />
