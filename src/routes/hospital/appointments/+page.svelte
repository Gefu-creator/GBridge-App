<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { CalendarClock, CalendarPlus, LogIn } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { dateTime, todayISO } from '#lib/utils/format.ts';
	import { APPOINTMENT_STATUS, APPOINTMENT_TYPES, HOSPITAL_DEPARTMENTS, label, tone, type Payer } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import PatientPicker, { type PickedPatient } from '#lib/components/domain/PatientPicker.svelte';
	import NewPatientModal from '#lib/components/hospital/NewPatientModal.svelte';
	import PayerFields from '#lib/components/hospital/PayerFields.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const canBook = $derived(['super_admin', 'hospital_admin', 'records_officer', 'nurse', 'nhis_officer'].includes(viewer().role));
	const q = useQuery(api.hospital.opd.appointments, () => withToken({}));
	const doctors = useQuery(api.hospital.common.staff, () => ({ token: tok(), role: 'doctor' }));
	let tab = $state('all');
	let term = $state('');
	let pageSize = $state(20);
	const rows = $derived(q.data ?? []);
	const c = (s: string) => rows.filter((r) => r.status === s).length;
	const filtered = $derived(
		rows
			.filter((r) => (tab === 'all' ? true : tab === 'cancelled' ? r.status === 'cancelled' : r.status === 'rescheduled'))
			.filter((r) => !term || `${r.patientName} ${r.patientNo} ${r.doctorName ?? ''}`.toLowerCase().includes(term.toLowerCase()))
			.sort((a, b) => a.scheduledAt - b.scheduledAt)
			.slice(0, pageSize)
	);

	let bookOpen = $state(false);
	let newOpen = $state(false);
	let patient = $state<PickedPatient | null>(null);
	let form = $state({ doctorId: '', department: 'General Outpatient (GOPD)', type: 'OnSite', date: todayISO(), time: '09:30', reason: '' });
	let busy = $state(false);
	async function book(e: SubmitEvent) {
		e.preventDefault();
		if (!patient) return toast.error('Select the patient.');
		busy = true;
		try {
			await client.mutation(api.hospital.opd.book, { token: tok(), patientId: patient._id as Id<'patients'>, doctorId: (form.doctorId || undefined) as Id<'users'> | undefined, department: form.department, type: form.type, scheduledAt: new Date(`${form.date}T${form.time}`).getTime(), reason: form.reason || undefined });
			toast.success('Appointment booked');
			bookOpen = false;
			patient = null;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}

	type Row = (typeof rows)[number];
	let action = $state<{ row: Row; kind: 'reschedule' | 'cancel' } | null>(null);
	let act = $state({ date: todayISO(), time: '10:00', reason: '' });
	async function doAction(e: SubmitEvent) {
		e.preventDefault();
		if (!action) return;
		busy = true;
		try {
			await client.mutation(api.hospital.opd.updateAppointment, { token: tok(), id: action.row._id, action: action.kind, scheduledAt: action.kind === 'reschedule' ? new Date(`${act.date}T${act.time}`).getTime() : undefined, reason: act.reason || undefined });
			toast.success(action.kind === 'reschedule' ? 'Appointment rescheduled' : 'Appointment cancelled');
			action = null;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	const quick = (row: Row, a: 'no_show' | 'complete') => client.mutation(api.hospital.opd.updateAppointment, { token: tok(), id: row._id, action: a }).then(() => toast.success('Updated')).catch((e) => toast.error(e));

	// Arrive → check in
	let arrive = $state<Row | null>(null);
	let payer = $state<Payer>('self');
	let enrolmentId = $state('');
	async function checkIn() {
		if (!arrive) return;
		busy = true;
		try {
			const res = await client.mutation(api.hospital.opd.checkIn, { token: tok(), patientId: arrive.patientId, type: arrive.type === 'Antenatal' ? 'antenatal' : arrive.type === 'Follow-up' ? 'follow_up' : 'new', department: arrive.department, doctorId: arrive.doctorId, payer, enrolmentId: payer === 'nhis' || payer === 'hmo' ? ((enrolmentId || undefined) as Id<'enrolments'> | undefined) : undefined, appointmentId: arrive._id, complaints: arrive.reason });
			toast.success(`Checked in · queue #${res.queueNo}`);
			arrive = null;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Appointments · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Front desk" title="Appointments" subtitle="Book, reschedule and check in scheduled patients." />

<div class="mb-5"><Tabs bind:value={tab} tabs={[{ id: 'all', label: 'All Appointments', count: rows.length }, { id: 'cancelled', label: 'Cancelled Requests', count: c('cancelled') }, { id: 'rescheduled', label: 'Rescheduled Requests', count: c('rescheduled') }]} /></div>

<div class="mb-6 grid gap-4 lg:grid-cols-[1fr_2fr]">
	<div class="flex items-center gap-4 rounded-3xl gradient-brand p-6 text-white shadow-glow">
		<span class="grid size-11 place-items-center rounded-2xl bg-white/20"><CalendarClock size={20} /></span>
		<div><p class="text-sm text-white/80">Total Appointment</p><p class="text-3xl font-extrabold">{rows.length}</p></div>
	</div>
	<div class="card grid grid-cols-2 divide-slate-100 sm:grid-cols-5 sm:divide-x">
		{#each [['Upcoming', c('upcoming') + c('rescheduled')], ['Ongoing', c('ongoing')], ['No Show', c('no_show')], ['Cancelled', c('cancelled')], ['Completed', c('completed')]] as [l, n] (l)}
			<div class="p-5"><p class="text-sm text-slate-500">{l}</p><p class="mt-1 text-2xl font-extrabold text-slate-900">{n}</p></div>
		{/each}
	</div>
</div>

<div class="card">
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
		<div class="flex flex-wrap items-center gap-3"><p class="section-title">Appointment List</p><SearchInput bind:value={term} placeholder="Search by patient/provider's name" class="w-full sm:w-72" /></div>
		{#if canBook}<button class="btn btn-primary" onclick={() => (bookOpen = true)}><CalendarPlus size={16} /> New Appointment</button>{/if}
	</div>
	{#if q.isLoading}<Loading rows={5} />{:else if !filtered.length}<EmptyState title="No appointments" icon={CalendarClock} />{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Patient Name</th><th>ID</th><th>Type</th><th>Date/Time</th><th>Doctor</th><th>Status</th><th></th></tr></thead>
				<tbody>
					{#each filtered as r (r._id)}
						<tr>
							<td><div class="flex items-center gap-3"><Avatar name={r.patientName} size="sm" /><div><p class="font-semibold uppercase">{r.patientName}</p><p class="text-[11px] text-slate-500">{r.patientEmail ?? r.patientPhone}</p></div></div></td>
							<td class="mono text-xs">{r.appointmentNo}</td>
							<td>{r.type}</td>
							<td class="text-sm">{dateTime(r.scheduledAt)}{#if r.previousAt}<p class="text-[11px] text-slate-400">was {dateTime(r.previousAt)}</p>{/if}</td>
							<td class="text-sm">{r.doctorName ?? '—'}<p class="text-[11px] text-slate-400">{r.department}</p></td>
							<td><Badge tone={tone(APPOINTMENT_STATUS, r.status)}>{label(APPOINTMENT_STATUS, r.status)}</Badge>{#if r.cancelReason}<p class="text-[11px] text-slate-400">{r.cancelReason}</p>{/if}</td>
							<td class="text-right whitespace-nowrap">
								{#if canBook && ['upcoming', 'rescheduled'].includes(r.status)}
									<button class="btn btn-primary btn-sm" onclick={() => { arrive = r; payer = 'self'; enrolmentId = ''; }}><LogIn size={14} /> Check in</button>
									<button class="btn btn-ghost btn-sm" onclick={() => { action = { row: r, kind: 'reschedule' }; act = { date: todayISO(), time: '10:00', reason: '' }; }}>Reschedule</button>
									<button class="btn btn-ghost btn-sm" onclick={() => quick(r, 'no_show')}>No show</button>
									<button class="btn btn-ghost btn-sm text-rose-600" onclick={() => { action = { row: r, kind: 'cancel' }; act.reason = ''; }}>Cancel</button>
								{:else if r.visitId}<a class="btn btn-ghost btn-sm" href="/hospital/opd/{r.visitId}">Open visit</a>{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="flex items-center gap-2 p-4 text-sm text-slate-500">Showing <select class="input select w-28" bind:value={pageSize}><option value={20}>20 Entries</option><option value={50}>50 Entries</option><option value={500}>All</option></select></div>
	{/if}
</div>

<Modal bind:open={bookOpen} title="New appointment" size="lg">
	<form id="book" class="space-y-5" onsubmit={book}>
		<Field label="Patient" required><PatientPicker bind:value={patient} onnew={() => (newOpen = true)} /></Field>
		<div class="grid gap-4 sm:grid-cols-2">
			<Field label="Department" required><select class="input select" bind:value={form.department}>{#each HOSPITAL_DEPARTMENTS.slice(0, 10) as d (d)}<option>{d}</option>{/each}</select></Field>
			<Field label="Doctor"><select class="input select" bind:value={form.doctorId}><option value="">Any available</option>{#each doctors.data ?? [] as d (d._id)}<option value={d._id}>{d.name}</option>{/each}</select></Field>
			<Field label="Type" required><select class="input select" bind:value={form.type}>{#each APPOINTMENT_TYPES as t (t)}<option>{t}</option>{/each}</select></Field>
			<div class="grid grid-cols-2 gap-3"><Field label="Date" required><input class="input" type="date" min={todayISO()} bind:value={form.date} required /></Field><Field label="Time" required><input class="input" type="time" bind:value={form.time} required /></Field></div>
		</div>
		<Field label="Reason"><input class="input" bind:value={form.reason} /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (bookOpen = false)}>Cancel</button><button class="btn btn-primary" form="book" disabled={busy}>Book appointment</button>{/snippet}
</Modal>

<Modal open={!!action} onclose={() => (action = null)} title={action?.kind === 'reschedule' ? 'Reschedule appointment' : 'Cancel appointment'} subtitle={action?.row.patientName} size="sm">
	<form id="act" class="space-y-4" onsubmit={doAction}>
		{#if action?.kind === 'reschedule'}
			<div class="grid grid-cols-2 gap-3"><Field label="New date" required><input class="input" type="date" min={todayISO()} bind:value={act.date} /></Field><Field label="Time" required><input class="input" type="time" bind:value={act.time} /></Field></div>
		{/if}
		<Field label="Reason" required={action?.kind === 'cancel'}><input class="input" bind:value={act.reason} /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (action = null)}>Back</button><button class="btn btn-primary" form="act" disabled={busy}>Confirm</button>{/snippet}
</Modal>

<Modal open={!!arrive} onclose={() => (arrive = null)} title="Check in {arrive?.patientName ?? ''}" subtitle="Opens today’s visit with {arrive?.doctorName ?? 'the next available doctor'}." size="md">
	{#if arrive}<PayerFields patientId={arrive.patientId} bind:payer bind:enrolmentId />{/if}
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (arrive = null)}>Cancel</button><button class="btn btn-primary" disabled={busy} onclick={checkIn}>Check in</button>{/snippet}
</Modal>

<NewPatientModal bind:open={newOpen} oncreated={(p) => (patient = p)} />
