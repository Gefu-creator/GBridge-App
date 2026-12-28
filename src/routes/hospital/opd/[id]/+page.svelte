<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { page } from '$app/state';
	import { BedDouble, CheckCheck, FlaskConical, HeartPulse, NotebookPen, Pill, Play, ShieldCheck, Stethoscope, X } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { age, dateTime, naira } from '#lib/utils/format.ts';
	import { ORDER_STATUS } from '#convex/lib/constants.ts';
	import { DIAGNOSES, NOTE_KINDS, PAYERS, RX_STATUS, TRIAGE_LEVELS, VISIT_STATUS, VISIT_TYPES, label, tone } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import BillCard from '#lib/components/hospital/BillCard.svelte';
	import VitalsStrip from '#lib/components/hospital/VitalsStrip.svelte';
	import VitalsFields, { blankVitals, cleanVitals } from '#lib/components/hospital/VitalsFields.svelte';
	import PrescriptionForm from '#lib/components/hospital/PrescriptionForm.svelte';
	import LabRequestForm from '#lib/components/hospital/LabRequestForm.svelte';
	import AdmitModal from '#lib/components/hospital/AdmitModal.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const role = $derived(viewer().role);
	const isDoctor = $derived(['super_admin', 'hospital_admin', 'doctor'].includes(role));
	const isClinical = $derived(['super_admin', 'hospital_admin', 'doctor', 'nurse'].includes(role));
	const id = $derived(page.params.id as Id<'visits'>);
	const q = useQuery(api.hospital.opd.get, () => ({ token: tok(), id }));
	const d = $derived(q.data);
	const v = $derived(d?.visit);
	const open = $derived(!!v && !['completed', 'cancelled', 'admitted'].includes(v.status));
	const picked = $derived(d?.patient ? { _id: d.patient._id, patientNo: d.patient.patientNo, name: d.patient.name, gender: d.patient.gender, dob: d.patient.dob, phone: d.patient.phone, email: d.patient.email, source: d.patient.source } : null);

	let consult = $state({ complaints: '', history: '', examination: '', diagnoses: [] as string[], plan: '' });
	let loadedFor = '';
	$effect(() => {
		if (v && loadedFor !== v._id) {
			loadedFor = v._id;
			consult = { complaints: v.complaints ?? '', history: v.history ?? '', examination: v.examination ?? '', diagnoses: [...(v.diagnoses ?? [])], plan: v.plan ?? '' };
		}
	});
	let dxInput = $state('');
	function addDx() {
		const x = dxInput.trim();
		if (x && !consult.diagnoses.includes(x)) consult.diagnoses.push(x);
		dxInput = '';
	}

	let busy = $state(false);
	async function run(fn: () => Promise<unknown>, ok: string) {
		busy = true;
		try {
			await fn();
			toast.success(ok);
			return true;
		} catch (e) {
			toast.error(e);
			return false;
		} finally {
			busy = false;
		}
	}
	const saveConsult = () => run(() => client.mutation(api.hospital.opd.saveConsult, { token: tok(), id, ...consult }), 'Consultation saved');
	const setStatus = (status: 'awaiting_results' | 'in_consultation' | 'completed' | 'cancelled', ok: string) => run(() => client.mutation(api.hospital.opd.setStatus, { token: tok(), id, status }), ok);
	async function complete() {
		if (await run(() => client.mutation(api.hospital.opd.saveConsult, { token: tok(), id, ...consult }), 'Consultation saved')) await setStatus('completed', 'Visit completed');
	}

	let rxOpen = $state(false);
	let labOpen = $state(false);
	let admitOpen = $state(false);
	let vitalsOpen = $state(false);
	let vitals = $state(blankVitals());
	let noteOpen = $state(false);
	let note = $state({ kind: 'progress', body: '' });
	async function saveVitals(e: SubmitEvent) {
		e.preventDefault();
		if (await run(() => client.mutation(api.hospital.opd.triage, { token: tok(), id, vitals: cleanVitals(vitals), triageLevel: v?.triageLevel ?? 'green' }), 'Vitals recorded')) vitalsOpen = false;
	}
	async function saveNote(e: SubmitEvent) {
		e.preventDefault();
		if (await run(() => client.mutation(api.hospital.opd.addNote, { token: tok(), visitId: id, kind: note.kind, body: note.body }), 'Note added')) {
			noteOpen = false;
			note = { kind: 'progress', body: '' };
		}
	}
</script>

<svelte:head><title>{v?.visitNo ?? 'Visit'} · GBridge General Hospital</title></svelte:head>

{#if !d || !v || !d.patient}
	<Loading rows={6} />
{:else}
	<PageHeader back="/hospital/opd" eyebrow="{VISIT_TYPES[v.type]} · {v.department}" title={d.patient.name} subtitle="{v.visitNo} · queue #{v.queueNo} · checked in {dateTime(v._creationTime)} by {v.createdByName}">
		{#snippet actions()}
			<Badge tone={tone(VISIT_STATUS, v.status)} dot>{label(VISIT_STATUS, v.status)}</Badge>
			{#if open && isDoctor && ['waiting', 'triaged'].includes(v.status)}<button class="btn btn-primary" disabled={busy} onclick={() => run(() => client.mutation(api.hospital.opd.startConsult, { token: tok(), id }), 'Consultation started')}><Play size={16} /> Start consultation</button>{/if}
			{#if open && isDoctor && !['waiting', 'triaged'].includes(v.status)}
				<button class="btn btn-outline" disabled={busy} onclick={() => (admitOpen = true)}><BedDouble size={16} /> Admit</button>
				<button class="btn btn-success" disabled={busy} onclick={complete}><CheckCheck size={16} /> Complete visit</button>
			{/if}
			{#if open && ['super_admin', 'hospital_admin', 'records_officer'].includes(role) && v.status === 'waiting'}<button class="btn btn-ghost" disabled={busy} onclick={() => confirm('Cancel this visit?') && setStatus('cancelled', 'Visit cancelled')}><X size={16} /> Cancel</button>{/if}
			{#if d.admission}<a class="btn btn-outline" href="/hospital/ipd/{d.admission._id}"><BedDouble size={16} /> View admission</a>{/if}
		{/snippet}
	</PageHeader>

	<div class="grid gap-6 xl:grid-cols-3">
		<div class="space-y-6 xl:col-span-2">
			<section class="card card-pad">
				<div class="mb-4 flex items-center justify-between">
					<p class="section-title flex items-center gap-2"><Stethoscope size={18} class="text-brand-600" /> Consultation</p>
					{#if v.doctorName}<span class="text-xs text-slate-500">{v.doctorName}{v.consultedAt ? ` · since ${dateTime(v.consultedAt)}` : ''}</span>{/if}
				</div>
				<fieldset class="grid gap-4" disabled={!open || !isDoctor}>
					<Field label="Presenting complaint"><textarea class="input min-h-16" bind:value={consult.complaints}></textarea></Field>
					<div class="grid gap-4 md:grid-cols-2">
						<Field label="History of presenting complaint"><textarea class="input" bind:value={consult.history}></textarea></Field>
						<Field label="Examination findings"><textarea class="input" bind:value={consult.examination}></textarea></Field>
					</div>
					<Field label="Diagnosis (ICD-10)" required>
						<div class="flex gap-2">
							<input class="input" list="dx" bind:value={dxInput} placeholder="Search diagnosis…" onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), addDx())} />
							<button type="button" class="btn btn-outline" onclick={addDx}>Add</button>
						</div>
						<datalist id="dx">{#each DIAGNOSES as x (x)}<option value={x}></option>{/each}</datalist>
						<div class="mt-2 flex flex-wrap gap-2">
							{#each consult.diagnoses as x, i (x)}<span class="chip chip-active">{x}{#if open && isDoctor}<button type="button" aria-label="Remove" onclick={() => consult.diagnoses.splice(i, 1)}><X size={12} /></button>{/if}</span>{/each}
						</div>
					</Field>
					<Field label="Plan / advice"><textarea class="input" bind:value={consult.plan} placeholder="Treatment plan, advice, follow-up"></textarea></Field>
				</fieldset>
				{#if open && isDoctor}
					<div class="mt-4 flex flex-wrap justify-end gap-2">
						{#if v.status === 'in_consultation'}<button class="btn btn-ghost" disabled={busy} onclick={() => setStatus('awaiting_results', 'Waiting for results')}>Waiting for results</button>{/if}
						{#if v.status === 'awaiting_results'}<button class="btn btn-ghost" disabled={busy} onclick={() => setStatus('in_consultation', 'Back in consultation')}>Resume consultation</button>{/if}
						<button class="btn btn-primary" disabled={busy} onclick={saveConsult}>Save consultation</button>
					</div>
				{/if}
			</section>

			<section class="card">
				<div class="flex items-center justify-between px-5 pt-5">
					<p class="section-title flex items-center gap-2"><Pill size={18} class="text-violet-600" /> Prescriptions</p>
					{#if open && isDoctor}<button class="btn btn-outline btn-sm" onclick={() => (rxOpen = true)}>New prescription</button>{/if}
				</div>
				<div class="p-5 pt-3">
					{#each d.prescriptions as rx (rx._id)}
						<div class="mb-3 rounded-2xl border border-slate-100 p-4">
							<div class="mb-2 flex items-center justify-between"><span class="mono text-xs font-semibold">{rx.rxNo}</span><Badge tone={tone(RX_STATUS, rx.status)}>{label(RX_STATUS, rx.status)}</Badge></div>
							{#each rx.items as it, i (i)}<p class="text-sm"><b>{it.name}</b> — {it.dosage}, {it.frequency.toUpperCase()}, {it.route}, {it.days} days <span class="text-slate-400">(qty {it.quantity}{it.dispensed ? `, ${it.dispensed} dispensed` : ''})</span></p>{/each}
							{#if rx.notes}<p class="mt-1 text-xs text-slate-500">{rx.notes}</p>{/if}
						</div>
					{:else}<p class="text-sm text-slate-500">No prescriptions for this visit.</p>{/each}
				</div>
			</section>

			<section class="card">
				<div class="flex items-center justify-between px-5 pt-5">
					<p class="section-title flex items-center gap-2"><FlaskConical size={18} class="text-brand-600" /> Lab investigations</p>
					{#if open && isClinical}<button class="btn btn-outline btn-sm" onclick={() => (labOpen = true)}>Request lab test</button>{/if}
				</div>
				<div class="p-5 pt-3">
					{#each d.orders as o (o._id)}
						<a href="/hospital/labs/{o._id}" class="mb-2 flex items-center justify-between rounded-2xl border border-slate-100 p-3 hover:border-brand-200">
							<div><p class="mono text-xs font-semibold">{o.orderNo}</p><p class="text-sm">{o.items.map((i) => i.name).join(', ')}</p></div>
							<Badge tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].label}</Badge>
						</a>
					{:else}<p class="text-sm text-slate-500">No lab requests yet. Requests go straight to the GBridge lab and results come back here.</p>{/each}
				</div>
			</section>

			<section class="card">
				<div class="flex items-center justify-between px-5 pt-5">
					<p class="section-title flex items-center gap-2"><NotebookPen size={18} class="text-amber-600" /> Clinical notes</p>
					{#if isClinical}<button class="btn btn-outline btn-sm" onclick={() => (noteOpen = true)}>Add note</button>{/if}
				</div>
				<div class="space-y-3 p-5 pt-3">
					{#each d.notes as n (n._id)}
						<div class="rounded-2xl bg-slate-50 p-3">
							<p class="text-xs text-slate-500"><b class="text-slate-700">{n.authorName}</b> · {label(NOTE_KINDS, n.kind)} · {dateTime(n._creationTime)}</p>
							<p class="mt-1 text-sm whitespace-pre-line">{n.body}</p>
							{#if n.vitals}<div class="mt-2"><VitalsStrip vitals={n.vitals} /></div>{/if}
						</div>
					{:else}<p class="text-sm text-slate-500">No notes yet.</p>{/each}
				</div>
			</section>
		</div>

		<div class="space-y-6">
			<section class="card card-pad">
				<div class="flex items-center gap-4">
					<Avatar name={d.patient.name} size="lg" />
					<div>
						<a href="/hospital/patients/{d.patient._id}" class="font-bold text-slate-900 hover:text-brand-600">{d.patient.name}</a>
						<p class="text-xs text-slate-500">{d.patient.patientNo} · {d.patient.gender} · {age(d.patient.dob)}</p>
						<p class="text-xs text-slate-500">{d.patient.phone}</p>
					</div>
				</div>
				<div class="mt-4 grid grid-cols-2 gap-2 text-xs">
					<div class="rounded-xl bg-slate-50 p-2"><p class="text-slate-500">Blood group</p><p class="font-semibold">{d.patient.bloodGroup ?? '—'}</p></div>
					<div class="rounded-xl bg-slate-50 p-2"><p class="text-slate-500">Genotype</p><p class="font-semibold">{d.patient.genotype ?? '—'}</p></div>
					<div class="col-span-2 rounded-xl bg-rose-50 p-2"><p class="text-rose-600">Allergies</p><p class="font-semibold text-rose-800">{d.patient.allergies || 'None recorded'}</p></div>
					{#if d.patient.chronicConditions}<div class="col-span-2 rounded-xl bg-amber-50 p-2"><p class="text-amber-700">Chronic conditions</p><p class="font-semibold">{d.patient.chronicConditions}</p></div>{/if}
				</div>
			</section>

			<section class="card card-pad">
				<p class="section-title mb-3 flex items-center gap-2"><ShieldCheck size={18} class="text-emerald-600" /> Payer</p>
				<p class="text-sm font-semibold">{PAYERS[v.payer]}</p>
				{#if d.cover}
					<p class="text-sm">{d.cover.hmo}</p>
					<p class="text-xs text-slate-500">{d.cover.plan} · <span class="mono">{d.cover.enroleeNo}</span></p>
					<p class="mt-2 text-xs {d.cover.live ? 'text-emerald-700' : 'text-rose-600'}">{d.cover.live ? `Eligible · valid to ${d.cover.validTo}` : 'Not eligible today'}{d.cover.drugCopay ? ` · ${d.cover.drugCopay}% drug co-pay` : ''}</p>
				{/if}
			</section>

			<section class="card card-pad">
				<div class="mb-3 flex items-center justify-between">
					<p class="section-title flex items-center gap-2"><HeartPulse size={18} class="text-rose-500" /> Vitals</p>
					{#if open && isClinical}<button class="btn btn-ghost btn-sm" onclick={() => { vitals = blankVitals(); vitalsOpen = true; }}>Record</button>{/if}
				</div>
				<VitalsStrip vitals={v.vitals} />
				{#if v.triageLevel}<p class="mt-3"><Badge tone={tone(TRIAGE_LEVELS, v.triageLevel)} dot>{label(TRIAGE_LEVELS, v.triageLevel)}</Badge> <span class="text-xs text-slate-500">{v.triagedByName ? `by ${v.triagedByName}` : ''}</span></p>{/if}
			</section>

			<BillCard bill={d.bill} title="Visit bill" patientName={d.patient.name} />

			{#if d.history.length}
				<section class="card card-pad">
					<p class="section-title mb-3">Previous visits</p>
					{#each d.history as h (h._id)}
						<a href="/hospital/opd/{h._id}" class="block border-b border-slate-100 py-2 text-sm last:border-0 hover:text-brand-600">
							<span class="text-xs text-slate-500">{dateTime(h._creationTime)}</span><br />{h.diagnoses?.join(', ') || h.complaints || VISIT_TYPES[h.type]}
						</a>
					{/each}
				</section>
			{/if}
		</div>
	</div>

	<Modal bind:open={rxOpen} title="New prescription" subtitle="Sent to the pharmacy; drugs are charged to this visit’s bill when dispensed." size="xl">
		{#if rxOpen}<PrescriptionForm patient={picked} visitId={id} oncancel={() => (rxOpen = false)} ondone={() => (rxOpen = false)} />{/if}
	</Modal>
	<Modal bind:open={labOpen} title="Add a new lab test request" subtitle="Goes straight to the GBridge lab. Charged to this visit’s bill." size="lg">
		{#if labOpen}<LabRequestForm patient={picked} visitId={id} diagnosis={consult.diagnoses[0] ?? ''} oncancel={() => (labOpen = false)} ondone={() => (labOpen = false)} />{/if}
	</Modal>
	<Modal bind:open={vitalsOpen} title="Record vitals" size="lg">
		<form id="vitals" onsubmit={saveVitals}><VitalsFields bind:value={vitals} /></form>
		{#snippet footer()}<button class="btn btn-ghost" onclick={() => (vitalsOpen = false)}>Cancel</button><button class="btn btn-primary" form="vitals" disabled={busy}>Save vitals</button>{/snippet}
	</Modal>
	<Modal bind:open={noteOpen} title="Add clinical note">
		<form id="note" class="space-y-4" onsubmit={saveNote}>
			<Field label="Type"><select class="input select" bind:value={note.kind}>{#each Object.entries(NOTE_KINDS) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></Field>
			<Field label="Note" required><textarea class="input min-h-32" bind:value={note.body} required></textarea></Field>
		</form>
		{#snippet footer()}<button class="btn btn-ghost" onclick={() => (noteOpen = false)}>Cancel</button><button class="btn btn-primary" form="note" disabled={busy}>Save note</button>{/snippet}
	</Modal>
	{#if admitOpen}<AdmitModal bind:open={admitOpen} patientId={d.patient._id} patientName={d.patient.name} visitId={id} diagnosis={consult.diagnoses[0] ?? ''} payer={v.payer} enrolmentId={v.enrolmentId ?? ''} />{/if}
{/if}
