<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { page } from '$app/state';
	import { ArrowRightLeft, DoorOpen, FlaskConical, HeartPulse, NotebookPen, Pill, ShieldCheck } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { age, dateTime, naira } from '#lib/utils/format.ts';
	import { ORDER_STATUS } from '#convex/lib/constants.ts';
	import { ADMISSION_STATUS, DISCHARGE_TYPES, NOTE_KINDS, PA_STATUS, PAYERS, RX_STATUS, label, tone } from '#convex/lib/hospital.ts';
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

	const client = useConvexClient();
	const viewer = useViewer();
	const role = $derived(viewer().role);
	const isDoctor = $derived(['super_admin', 'hospital_admin', 'doctor'].includes(role));
	const isClinical = $derived(['super_admin', 'hospital_admin', 'doctor', 'nurse'].includes(role));
	const id = $derived(page.params.id as Id<'admissions'>);
	const q = useQuery(api.hospital.ipd.get, () => ({ token: tok(), id }));
	const beds = useQuery(api.hospital.ipd.bedsAvailable, () => ({ token: tok() }));
	const d = $derived(q.data);
	const a = $derived(d?.admission);
	const live = $derived(a?.status === 'admitted');
	const picked = $derived(d?.patient ? { _id: d.patient._id, patientNo: d.patient.patientNo, name: d.patient.name, gender: d.patient.gender, dob: d.patient.dob, phone: d.patient.phone, email: d.patient.email, source: d.patient.source } : null);
	const vitalsTrail = $derived((d?.notes ?? []).filter((n) => n.vitals).slice(0, 8));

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
	let rxOpen = $state(false);
	let labOpen = $state(false);
	let noteOpen = $state(false);
	let note = $state({ kind: 'ward_round', body: '', withVitals: false, vitals: blankVitals() });
	let transferOpen = $state(false);
	let bedId = $state('');
	let dischargeOpen = $state(false);
	let dc = $state({ type: 'routine' as keyof typeof DISCHARGE_TYPES, summary: '', followUp: '' });

	async function saveNote(e: SubmitEvent) {
		e.preventDefault();
		if (await run(() => client.mutation(api.hospital.opd.addNote, { token: tok(), admissionId: id, kind: note.kind, body: note.body, vitals: note.withVitals ? cleanVitals(note.vitals) : undefined }), 'Note added')) {
			noteOpen = false;
			note = { kind: 'ward_round', body: '', withVitals: false, vitals: blankVitals() };
		}
	}
	async function transfer(e: SubmitEvent) {
		e.preventDefault();
		if (await run(() => client.mutation(api.hospital.ipd.transfer, { token: tok(), id, bedId: bedId as Id<'beds'> }), 'Patient moved')) transferOpen = false;
	}
	async function discharge(e: SubmitEvent) {
		e.preventDefault();
		if (await run(() => client.mutation(api.hospital.ipd.discharge, { token: tok(), id, type: dc.type, summary: dc.summary, followUp: dc.followUp || undefined }), 'Patient discharged — bed days added to the bill')) dischargeOpen = false;
	}
</script>

<svelte:head><title>{a?.admissionNo ?? 'Admission'} · GBridge General Hospital</title></svelte:head>

{#if !d || !a || !d.patient}
	<Loading rows={6} />
{:else}
	<PageHeader back="/hospital/ipd/admissions" eyebrow="{d.ward?.name ?? ''} · bed {d.bed?.label ?? ''}" title={d.patient.name} subtitle="{a.admissionNo} · admitted {dateTime(a.admittedAt)} by {a.doctorName} · day {a.days}">
		{#snippet actions()}
			<Badge tone={tone(ADMISSION_STATUS, a.status)} dot>{label(ADMISSION_STATUS, a.status)}</Badge>
			{#if live && isClinical}<button class="btn btn-outline" onclick={() => (transferOpen = true)}><ArrowRightLeft size={16} /> Transfer bed</button>{/if}
			{#if live && isDoctor}<button class="btn btn-primary" onclick={() => (dischargeOpen = true)}><DoorOpen size={16} /> Discharge</button>{/if}
		{/snippet}
	</PageHeader>

	<div class="grid gap-6 xl:grid-cols-3">
		<div class="space-y-6 xl:col-span-2">
			<section class="card card-pad">
				<p class="section-title mb-3">Admission</p>
				<div class="grid gap-4 text-sm sm:grid-cols-2">
					<div><p class="text-xs text-slate-500">Reason</p><p class="font-medium">{a.reason}</p></div>
					<div><p class="text-xs text-slate-500">Diagnosis</p><p class="font-medium">{a.diagnosis ?? '—'}</p></div>
					<div><p class="text-xs text-slate-500">Bed history</p>{#each a.bedHistory as h, i (i)}<p class="text-xs">{dateTime(h.at)} · {h.wardName} {h.bed} <span class="text-slate-400">({h.by})</span></p>{/each}</div>
					{#if a.dischargedAt}<div><p class="text-xs text-slate-500">Discharged</p><p class="font-medium">{dateTime(a.dischargedAt)} · {a.dischargeType}</p></div>{/if}
				</div>
				{#if a.dischargeSummary}<div class="mt-4 rounded-2xl bg-emerald-50 p-4 text-sm"><p class="mb-1 text-xs font-semibold text-emerald-700 uppercase">Discharge summary</p><p class="whitespace-pre-line">{a.dischargeSummary}</p>{#if a.followUp}<p class="mt-2 text-xs"><b>Follow-up:</b> {a.followUp}</p>{/if}</div>{/if}
			</section>

			<section class="card">
				<div class="flex items-center justify-between px-5 pt-5">
					<p class="section-title flex items-center gap-2"><NotebookPen size={18} class="text-amber-600" /> Ward rounds & nursing notes</p>
					{#if live && isClinical}<button class="btn btn-outline btn-sm" onclick={() => (noteOpen = true)}>Add note</button>{/if}
				</div>
				<div class="space-y-3 p-5 pt-3">
					{#each d.notes as n (n._id)}
						<div class={['rounded-2xl p-3', n.kind === 'nursing' ? 'bg-sky-50/70' : 'bg-slate-50']}>
							<p class="text-xs text-slate-500"><b class="text-slate-700">{n.authorName}</b> · {label(NOTE_KINDS, n.kind)} · {dateTime(n._creationTime)}</p>
							<p class="mt-1 text-sm whitespace-pre-line">{n.body}</p>
							{#if n.vitals}<div class="mt-2"><VitalsStrip vitals={n.vitals} /></div>{/if}
						</div>
					{:else}<p class="text-sm text-slate-500">No notes yet.</p>{/each}
				</div>
			</section>

			<section class="card">
				<div class="flex items-center justify-between px-5 pt-5">
					<p class="section-title flex items-center gap-2"><Pill size={18} class="text-violet-600" /> Medication orders</p>
					{#if live && isDoctor}<button class="btn btn-outline btn-sm" onclick={() => (rxOpen = true)}>Prescribe</button>{/if}
				</div>
				<div class="p-5 pt-3">
					{#each d.prescriptions as rx (rx._id)}
						<div class="mb-3 rounded-2xl border border-slate-100 p-4">
							<div class="mb-2 flex items-center justify-between"><span class="mono text-xs font-semibold">{rx.rxNo} · {rx.prescriberName}</span><Badge tone={tone(RX_STATUS, rx.status)}>{label(RX_STATUS, rx.status)}</Badge></div>
							{#each rx.items as it, i (i)}<p class="text-sm"><b>{it.name}</b> — {it.dosage}, {it.frequency.toUpperCase()}, {it.route}, {it.days} days</p>{/each}
						</div>
					{:else}<p class="text-sm text-slate-500">No medication orders.</p>{/each}
				</div>
			</section>

			<section class="card">
				<div class="flex items-center justify-between px-5 pt-5">
					<p class="section-title flex items-center gap-2"><FlaskConical size={18} class="text-brand-600" /> Investigations</p>
					{#if live && isClinical}<button class="btn btn-outline btn-sm" onclick={() => (labOpen = true)}>Request lab test</button>{/if}
				</div>
				<div class="p-5 pt-3">
					{#each d.orders as o (o._id)}
						<a href="/hospital/labs/{o._id}" class="mb-2 flex items-center justify-between rounded-2xl border border-slate-100 p-3 hover:border-brand-200">
							<div><p class="mono text-xs font-semibold">{o.orderNo}</p><p class="text-sm">{o.items.map((i) => i.name).join(', ')}</p></div>
							<Badge tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].label}</Badge>
						</a>
					{:else}<p class="text-sm text-slate-500">No investigations requested during this admission.</p>{/each}
				</div>
			</section>
		</div>

		<div class="space-y-6">
			<section class="card card-pad">
				<div class="flex items-center gap-4">
					<Avatar name={d.patient.name} size="lg" />
					<div>
						<a href="/hospital/patients/{d.patient._id}" class="font-bold hover:text-brand-600">{d.patient.name}</a>
						<p class="text-xs text-slate-500">{d.patient.patientNo} · {d.patient.gender} · {age(d.patient.dob)}</p>
						<p class="text-xs text-rose-600">Allergies: {d.patient.allergies || 'none recorded'}</p>
					</div>
				</div>
			</section>
			<section class="card card-pad">
				<p class="section-title mb-2 flex items-center gap-2"><ShieldCheck size={18} class="text-emerald-600" /> Payer</p>
				<p class="text-sm font-semibold">{PAYERS[a.payer]}</p>
				{#if d.cover}<p class="text-sm">{d.cover.hmo}</p><p class="text-xs text-slate-500">{d.cover.plan} · <span class="mono">{d.cover.enroleeNo}</span></p>{/if}
				{#if a.paCode}<p class="mt-2 text-xs text-emerald-700">PA code <span class="mono font-semibold">{a.paCode}</span></p>{/if}
				{#each d.preauths as p (p._id)}<p class="mt-1 text-xs"><Badge tone={tone(PA_STATUS, p.status)}>{label(PA_STATUS, p.status)}</Badge> {p.service} · {naira(p.approvedAmount ?? p.estimatedCost, 0)}</p>{/each}
			</section>
			<section class="card card-pad">
				<p class="section-title mb-3 flex items-center gap-2"><HeartPulse size={18} class="text-rose-500" /> Vitals chart</p>
				{#each vitalsTrail as n (n._id)}
					<div class="border-b border-slate-100 py-2 last:border-0"><p class="mb-1 text-[11px] text-slate-500">{dateTime(n.vitals?.at ?? n._creationTime)} · {n.authorName}</p><VitalsStrip vitals={n.vitals} /></div>
				{:else}<p class="text-sm text-slate-500">Add a note with vitals to start the chart.</p>{/each}
			</section>
			<BillCard bill={d.bill} title="Admission bill" patientName={d.patient.name} />
		</div>
	</div>

	<Modal bind:open={noteOpen} title="Add note" size="lg">
		<form id="note" class="space-y-4" onsubmit={saveNote}>
			<Field label="Type"><select class="input select" bind:value={note.kind}>{#each Object.entries(NOTE_KINDS) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></Field>
			<Field label="Note" required><textarea class="input min-h-28" bind:value={note.body} required></textarea></Field>
			<label class="flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={note.withVitals} /> Record vitals with this note</label>
			{#if note.withVitals}<VitalsFields bind:value={note.vitals} />{/if}
		</form>
		{#snippet footer()}<button class="btn btn-ghost" onclick={() => (noteOpen = false)}>Cancel</button><button class="btn btn-primary" form="note" disabled={busy}>Save note</button>{/snippet}
	</Modal>
	<Modal bind:open={transferOpen} title="Transfer to another bed" subtitle="Days in the current ward are billed at its rate before the move." size="sm">
		<form id="transfer" onsubmit={transfer}>
			<Field label="New bed" required><select class="input select" bind:value={bedId} required><option value="">Select bed…</option>{#each beds.data ?? [] as b (b._id)}<option value={b._id}>{b.wardName} · {b.label} ({naira(b.dailyRate, 0)}/day)</option>{/each}</select></Field>
		</form>
		{#snippet footer()}<button class="btn btn-ghost" onclick={() => (transferOpen = false)}>Cancel</button><button class="btn btn-primary" form="transfer" disabled={busy}>Transfer</button>{/snippet}
	</Modal>
	<Modal bind:open={dischargeOpen} title="Discharge {d.patient.name}" subtitle="Bed days ({a.days}) and nursing care are added to the bill. The bed goes for cleaning." size="lg">
		<form id="dc" class="space-y-4" onsubmit={discharge}>
			<Field label="Discharge type" required><select class="input select" bind:value={dc.type}>{#each Object.entries(DISCHARGE_TYPES) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></Field>
			<Field label="Discharge summary" required hint="Final diagnosis, treatment given, condition at discharge, medications to take home."><textarea class="input min-h-36" bind:value={dc.summary} required></textarea></Field>
			<Field label="Follow-up"><input class="input" bind:value={dc.followUp} placeholder="e.g. Review in GOPD in 1 week" /></Field>
		</form>
		{#snippet footer()}<button class="btn btn-ghost" onclick={() => (dischargeOpen = false)}>Cancel</button><button class="btn btn-primary" form="dc" disabled={busy}>Discharge patient</button>{/snippet}
	</Modal>
	<Modal bind:open={rxOpen} title="Medication order" size="xl">
		{#if rxOpen}<PrescriptionForm patient={picked} admissionId={id} oncancel={() => (rxOpen = false)} ondone={() => (rxOpen = false)} />{/if}
	</Modal>
	<Modal bind:open={labOpen} title="Request lab test" size="lg">
		{#if labOpen}<LabRequestForm patient={picked} admissionId={id} diagnosis={a.diagnosis ?? ''} oncancel={() => (labOpen = false)} ondone={() => (labOpen = false)} />{/if}
	</Modal>
{/if}
