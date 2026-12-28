<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Activity, Clock, Siren, Stethoscope, UserCheck, Users } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { ago, age } from '#lib/utils/format.ts';
	import { HOSPITAL_DEPARTMENTS, PAYERS, TRIAGE_LEVELS, VISIT_STATUS, VISIT_TYPES, label, tone, type Payer } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import PatientPicker, { type PickedPatient } from '#lib/components/domain/PatientPicker.svelte';
	import PayerFields from '#lib/components/hospital/PayerFields.svelte';
	import NewPatientModal from '#lib/components/hospital/NewPatientModal.svelte';
	import VitalsFields, { blankVitals, cleanVitals, type Vitals } from '#lib/components/hospital/VitalsFields.svelte';
	import VitalsStrip from '#lib/components/hospital/VitalsStrip.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const role = $derived(viewer().role);
	const canFront = $derived(['super_admin', 'hospital_admin', 'records_officer', 'nurse', 'nhis_officer'].includes(role));
	const canTriage = $derived(['super_admin', 'hospital_admin', 'doctor', 'nurse'].includes(role));
	const q = useQuery(api.hospital.opd.queue, () => withToken({ scope: 'today' as const }));
	const doctors = useQuery(api.hospital.common.staff, () => ({ token: tok(), role: 'doctor' }));
	let tab = $state('active');
	let term = $state('');
	const rows = $derived(q.data ?? []);
	const filtered = $derived(
		rows
			.filter((r) => (tab === 'active' ? !['completed', 'cancelled', 'admitted'].includes(r.status) : tab === 'all' ? true : r.status === tab))
			.filter((r) => !term || `${r.patientName} ${r.patientNo} ${r.visitNo}`.toLowerCase().includes(term.toLowerCase()))
			.sort((a, b) => (tab === 'active' ? (b.triageLevel === 'red' ? 1 : 0) - (a.triageLevel === 'red' ? 1 : 0) || a.queueNo - b.queueNo : b._creationTime - a._creationTime))
	);
	const count = (s: string) => rows.filter((r) => r.status === s).length;

	// Check-in
	let checkOpen = $state(page.url.searchParams.has('checkin'));
	let newOpen = $state(false);
	let patient = $state<PickedPatient | null>(null);
	let form = $state({ type: 'new' as keyof typeof VISIT_TYPES, department: 'General Outpatient (GOPD)', doctorId: '', complaints: '' });
	let payer = $state<Payer>('self');
	let enrolmentId = $state('');
	let busy = $state(false);
	async function checkIn(e: SubmitEvent) {
		e.preventDefault();
		if (!patient) return toast.error('Select or register the patient.');
		busy = true;
		try {
			const res = await client.mutation(api.hospital.opd.checkIn, {
				token: tok(),
				patientId: patient._id as Id<'patients'>,
				type: form.type,
				department: form.department,
				doctorId: (form.doctorId || undefined) as Id<'users'> | undefined,
				payer,
				enrolmentId: payer === 'nhis' || payer === 'hmo' ? ((enrolmentId || undefined) as Id<'enrolments'> | undefined) : undefined,
				complaints: form.complaints || undefined
			});
			toast.success(`Checked in · queue #${res.queueNo}`, res.visitNo);
			checkOpen = false;
			patient = null;
			form = { type: 'new', department: 'General Outpatient (GOPD)', doctorId: '', complaints: '' };
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}

	// Triage
	let triageFor = $state<(typeof rows)[number] | null>(null);
	let triage = $state({ vitals: blankVitals(), level: 'green' as 'green' | 'yellow' | 'red', complaints: '' });
	function openTriage(r: (typeof rows)[number]) {
		triageFor = r;
		triage = { vitals: { ...blankVitals(), ...(r.vitals ?? {}) } as Vitals, level: r.triageLevel ?? 'green', complaints: r.complaints ?? '' };
	}
	async function saveTriage(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await client.mutation(api.hospital.opd.triage, { token: tok(), id: triageFor!._id, vitals: cleanVitals(triage.vitals), triageLevel: triage.level, complaints: triage.complaints || undefined });
			toast.success('Triage saved');
			triageFor = null;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>OPD queue · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Out-patients" title="Queue & triage" subtitle="Check patients in, record vitals and triage, then hand over to the consulting doctor.">
	{#snippet actions()}
		<a class="btn btn-outline" href="/hospital/opd/history"><Clock size={16} /> Visit history</a>
		{#if canFront}<button class="btn btn-primary" onclick={() => (checkOpen = true)}><UserCheck size={16} /> Check in patient</button>{/if}
	{/snippet}
</PageHeader>

<div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
	<StatCard label="Checked in today" value={rows.length} icon={Users} tone="brand" />
	<StatCard label="Waiting / triaged" value={count('waiting') + count('triaged')} icon={Clock} tone="amber" />
	<StatCard label="With a doctor" value={count('in_consultation') + count('awaiting_results')} icon={Stethoscope} tone="violet" />
	<StatCard label="Emergencies" value={rows.filter((r) => r.triageLevel === 'red').length} icon={Siren} tone="rose" />
</div>

<div class="card">
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
		<Tabs bind:value={tab} tabs={[
			{ id: 'active', label: 'In queue', count: rows.filter((r) => !['completed', 'cancelled', 'admitted'].includes(r.status)).length },
			{ id: 'waiting', label: 'Waiting', count: count('waiting') },
			{ id: 'triaged', label: 'Triaged', count: count('triaged') },
			{ id: 'in_consultation', label: 'In consultation', count: count('in_consultation') },
			{ id: 'awaiting_results', label: 'Awaiting results', count: count('awaiting_results') },
			{ id: 'all', label: 'All today', count: rows.length }
		]} />
		<SearchInput bind:value={term} placeholder="Search patient or visit no." class="w-full sm:w-72" />
	</div>
	{#if q.isLoading}
		<Loading rows={5} />
	{:else if !filtered.length}
		<EmptyState title="Nobody here" body="Patients appear here as soon as they are checked in." icon={Stethoscope} />
	{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>#</th><th>Patient</th><th>Visit</th><th>Vitals</th><th>Triage</th><th>Doctor</th><th>Status</th><th></th></tr></thead>
				<tbody>
					{#each filtered as r (r._id)}
						<tr class={[r.triageLevel === 'red' && 'bg-rose-50/60']}>
							<td class="text-lg font-extrabold text-slate-300">{r.queueNo}</td>
							<td>
								<a href="/hospital/opd/{r._id}" class="flex items-center gap-3">
									<Avatar name={r.patientName} size="sm" />
									<div><p class="font-semibold text-slate-900 hover:text-brand-600">{r.patientName}</p><p class="text-[11px] text-slate-500">{r.patientNo} · {r.patientGender} · {age(r.patientDob)}</p></div>
								</a>
							</td>
							<td><p class="text-sm">{VISIT_TYPES[r.type]}</p><p class="text-[11px] text-slate-500">{r.department} · {PAYERS[r.payer]}</p></td>
							<td class="max-w-64"><VitalsStrip vitals={r.vitals} /></td>
							<td>{#if r.triageLevel}<Badge tone={tone(TRIAGE_LEVELS, r.triageLevel)} dot>{label(TRIAGE_LEVELS, r.triageLevel)}</Badge>{:else}<span class="text-xs text-slate-400">Not triaged</span>{/if}</td>
							<td class="text-sm text-slate-600">{r.doctorName ?? '—'}</td>
							<td><Badge tone={tone(VISIT_STATUS, r.status)}>{label(VISIT_STATUS, r.status)}</Badge><p class="mt-0.5 text-[11px] text-slate-400">{ago(r._creationTime)}</p></td>
							<td class="text-right whitespace-nowrap">
								{#if canTriage && ['waiting', 'triaged'].includes(r.status)}<button class="btn btn-outline btn-sm" onclick={() => openTriage(r)}><Activity size={14} /> Triage</button>{/if}
								<button class="btn btn-ghost btn-sm" onclick={() => goto(`/hospital/opd/${r._id}`)}>Open</button>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<Modal bind:open={checkOpen} title="Check in patient" subtitle="Opens an out-patient visit and the patient’s bill with the consultation fee." size="lg">
	<form id="checkin" class="space-y-5" onsubmit={checkIn}>
		<Field label="Patient" required><PatientPicker bind:value={patient} onnew={() => (newOpen = true)} /></Field>
		<div class="grid gap-4 sm:grid-cols-3">
			<Field label="Visit type" required><select class="input select" bind:value={form.type}>{#each Object.entries(VISIT_TYPES) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></Field>
			<Field label="Department / clinic" required><select class="input select" bind:value={form.department}>{#each HOSPITAL_DEPARTMENTS.slice(0, 10) as d (d)}<option>{d}</option>{/each}</select></Field>
			<Field label="Doctor"><select class="input select" bind:value={form.doctorId}><option value="">Next available</option>{#each doctors.data ?? [] as d (d._id)}<option value={d._id}>{d.name}</option>{/each}</select></Field>
		</div>
		{#if patient}<PayerFields patientId={patient._id} bind:payer bind:enrolmentId />{/if}
		<Field label="Presenting complaint"><textarea class="input" bind:value={form.complaints} placeholder="e.g. Fever and headache for 3 days"></textarea></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (checkOpen = false)}>Cancel</button><button class="btn btn-primary" form="checkin" disabled={busy}>Check in</button>{/snippet}
</Modal>

<Modal open={!!triageFor} onclose={() => (triageFor = null)} title="Triage · {triageFor?.patientName ?? ''}" subtitle="Vitals and urgency. Red cases go to the top of the queue." size="lg">
	<form id="triage" class="space-y-5" onsubmit={saveTriage}>
		<VitalsFields bind:value={triage.vitals} />
		<Field label="Urgency" required>
			<div class="flex flex-wrap gap-2">
				{#each Object.entries(TRIAGE_LEVELS) as [k, t] (k)}
					<button type="button" class={['chip', triage.level === k && 'chip-active']} onclick={() => (triage.level = k as 'green')}>{t.label}</button>
				{/each}
			</div>
		</Field>
		<Field label="Presenting complaint"><textarea class="input" bind:value={triage.complaints}></textarea></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (triageFor = null)}>Cancel</button><button class="btn btn-primary" form="triage" disabled={busy}>Save triage</button>{/snippet}
</Modal>

<NewPatientModal bind:open={newOpen} oncreated={(p) => (patient = p)} />
