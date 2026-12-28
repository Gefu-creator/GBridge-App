<script lang="ts">
	import { useConvexClient } from 'convex-svelte';
	import { Activity, ArrowRight, HeartPulse, Stethoscope, UserRound } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { blankPatient, compact } from '#lib/forms.ts';
	import { COMMON_COMPLAINTS, PROVISIONAL_DIAGNOSES } from '#convex/lib/constants.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import PatientPicker, { type PickedPatient } from '#lib/components/domain/PatientPicker.svelte';
	import PatientFields from '#lib/components/domain/PatientFields.svelte';
	import OrderForm from '#lib/components/domain/OrderForm.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';

	const client = useConvexClient();
	let step = $state(1);
	let patient = $state<PickedPatient | null>(null);
	let newOpen = $state(false);
	let np = $state(blankPatient());
	let busy = $state(false);
	let vitals = $state({ bp: '', pulse: '', temp: '', respRate: '', spo2: '', weight: '', height: '' });
	let enc = $state({ complaints: [] as string[], history: '', findings: '', provisionalDiagnosis: '', plan: '' });
	let encounterId = $state<string | undefined>();
	const bmi = $derived(vitals.weight && vitals.height ? (Number(vitals.weight) / (Number(vitals.height) / 100) ** 2).toFixed(1) : '');

	async function register(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			const res = await client.mutation(api.patients.create, { token: tok(), ...compact(np), source: 'walk_in', createPortalAccount: !!np.email });
			patient = { _id: res.id, patientNo: res.patientNo, name: `${np.firstName} ${np.lastName}`, gender: np.gender, dob: np.dob, phone: np.phone, email: np.email, whatsapp: np.whatsapp, source: 'walk_in' };
			toast.success('Patient registered', `GBridge ID ${res.patientNo}${res.account ? ' · portal login sent' : ''}`);
			newOpen = false;
			np = blankPatient();
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}

	async function saveEncounter(e: SubmitEvent) {
		e.preventDefault();
		if (!patient) return;
		busy = true;
		try {
			encounterId = await client.mutation(api.patients.addEncounter, {
				token: tok(),
				patientId: patient._id as Id<'patients'>,
				vitals: compact(vitals),
				...compact({ ...enc, complaints: enc.complaints.join(', ') })
			});
			toast.success('Clinical assessment recorded');
			step = 3;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	const toggle = (c: string) => (enc.complaints = enc.complaints.includes(c) ? enc.complaints.filter((x) => x !== c) : [...enc.complaints, c]);
</script>

<svelte:head><title>Walk-in desk · GBridge Lab</title></svelte:head>

<PageHeader eyebrow="Front desk" title="Walk-in desk" subtitle="Register self-referred patients, record vitals and complaints, then order the tests they need." />

<ol class="mb-6 grid gap-3 sm:grid-cols-3">
	{#each [[1, 'Identify patient', UserRound], [2, 'Clinical assessment', HeartPulse], [3, 'Order tests', Stethoscope]] as const as [n, label, Icon] (n)}
		<li class="flex items-center gap-3 rounded-2xl border p-4 {step === n ? 'border-brand-300 bg-brand-50' : step > (n as number) ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-white'}">
			<span class="grid size-9 place-items-center rounded-xl {step >= (n as number) ? 'gradient-brand text-white' : 'bg-slate-100 text-slate-400'}"><Icon size={18} /></span>
			<span class="text-sm font-semibold">{n}. {label}</span>
		</li>
	{/each}
</ol>

{#if step === 1}
	<div class="card card-pad max-w-2xl">
		<p class="section-title">Find a returning patient or register a new one</p>
		<div class="mt-4"><PatientPicker bind:value={patient} onnew={() => (newOpen = true)} /></div>
		<div class="mt-6 flex justify-end gap-2">
			<button class="btn btn-outline" onclick={() => (newOpen = true)}>Register new patient</button>
			<button class="btn btn-primary" disabled={!patient} onclick={() => (step = 2)}>Continue <ArrowRight size={16} /></button>
		</div>
	</div>
{:else if step === 2}
	<form class="grid gap-6 xl:grid-cols-3" onsubmit={saveEncounter}>
		<div class="card card-pad xl:col-span-2">
			<p class="section-title flex items-center gap-2"><Activity size={18} class="text-rose-500" /> Vital signs</p>
			<div class="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
				<Field label="Blood pressure (mmHg)"><input class="input" placeholder="120/80" bind:value={vitals.bp} /></Field>
				<Field label="Pulse (bpm)"><input class="input" inputmode="numeric" bind:value={vitals.pulse} /></Field>
				<Field label="Temperature (°C)"><input class="input" inputmode="decimal" bind:value={vitals.temp} /></Field>
				<Field label="Resp. rate (/min)"><input class="input" inputmode="numeric" bind:value={vitals.respRate} /></Field>
				<Field label="SpO₂ (%)"><input class="input" inputmode="numeric" bind:value={vitals.spo2} /></Field>
				<Field label="Weight (kg)"><input class="input" inputmode="decimal" bind:value={vitals.weight} /></Field>
				<Field label="Height (cm)"><input class="input" inputmode="decimal" bind:value={vitals.height} /></Field>
				<Field label="BMI"><input class="input bg-slate-50" readonly value={bmi} /></Field>
			</div>
			<p class="section-title mt-6">Presenting complaints</p>
			<div class="mt-3 flex flex-wrap gap-2">
				{#each COMMON_COMPLAINTS as c (c)}<button type="button" class="chip {enc.complaints.includes(c) ? 'chip-active' : ''}" onclick={() => toggle(c)}>{c}</button>{/each}
			</div>
			<div class="mt-4 grid gap-4 md:grid-cols-2">
				<Field label="History of presenting complaint"><textarea class="input textarea" rows="3" bind:value={enc.history}></textarea></Field>
				<Field label="Examination findings"><textarea class="input textarea" rows="3" bind:value={enc.findings}></textarea></Field>
				<Field label="Provisional diagnosis">
					<select class="input select" bind:value={enc.provisionalDiagnosis}>
						<option value="">Select…</option>
						{#each PROVISIONAL_DIAGNOSES as d (d)}<option>{d}</option>{/each}
					</select>
				</Field>
				<Field label="Plan / notes"><input class="input" bind:value={enc.plan} /></Field>
			</div>
		</div>
		<div class="card card-pad h-fit">
			<p class="text-xs text-slate-500">Patient</p>
			<p class="text-lg font-bold">{patient?.name}</p>
			<p class="mono text-xs text-slate-500">{patient?.patientNo}</p>
			<div class="mt-6 space-y-2">
				<button class="btn btn-primary w-full" disabled={busy}>Save & order tests</button>
				<button type="button" class="btn btn-ghost w-full" onclick={() => (step = 3)}>Skip assessment</button>
				<button type="button" class="btn btn-ghost w-full" onclick={() => (step = 1)}>Back</button>
			</div>
		</div>
	</form>
{:else}
	<OrderForm mode="lab" initialPatient={patient} {encounterId} defaultSource="walk_in" defaultDiagnosis={enc.provisionalDiagnosis} />
{/if}

<Modal bind:open={newOpen} title="Register walk-in patient" subtitle="A unique GBridge patient ID is generated automatically. Results go to the WhatsApp number and email given here." size="lg">
	<form id="walkin-new" onsubmit={register}><PatientFields bind:value={np} /></form>
	{#snippet footer()}
		<button class="btn btn-outline" type="button" onclick={() => (newOpen = false)}>Cancel</button>
		<button class="btn btn-primary" form="walkin-new" disabled={busy}>Register patient</button>
	{/snippet}
</Modal>
