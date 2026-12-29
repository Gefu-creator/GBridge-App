<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { page } from '$app/state';
	import { BedDouble, CalendarClock, FlaskConical, Pill, Receipt, ShieldCheck, Stethoscope, UserCheck } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { age, date, dateTime, naira } from '#lib/utils/format.ts';
	import { ORDER_STATUS } from '#convex/lib/constants.ts';
	import { ADMISSION_STATUS, APPOINTMENT_STATUS, BILL_STATUS, ENROLMENT_STATUS, MEMBERSHIP, NOTE_KINDS, PAYERS, RX_STATUS, VISIT_STATUS, VISIT_TYPES, label, tone } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';

	const id = $derived(page.params.id as Id<'patients'>);
	const q = useQuery(api.hospital.common.chart, () => ({ token: tok(), patientId: id }));
	const d = $derived(q.data);
	let tab = $state('visits');
	const balance = $derived((d?.bills ?? []).filter((b) => b.status !== 'void').reduce((s, b) => s + Math.max(0, b.patientTotal - b.amountPaid), 0));
</script>

<svelte:head><title>{d?.patient.name ?? 'Patient'} · GBridge General Hospital</title></svelte:head>

{#if !d}
	<Loading rows={6} />
{:else}
	{const p = $derived(d.patient)}
	<PageHeader back="/hospital/patients" eyebrow="Patient chart" title={p.name} subtitle="{p.patientNo} · {p.gender} · {age(p.dob)} · {p.phone}">
		{#snippet actions()}
			<a class="btn btn-outline" href="/hospital/appointments"><CalendarClock size={16} /> Book appointment</a>
			<a class="btn btn-primary" href="/hospital/opd?checkin=1"><UserCheck size={16} /> Check in</a>
		{/snippet}
	</PageHeader>

	<div class="mb-6 grid gap-4 lg:grid-cols-4">
		<div class="card card-pad flex items-center gap-4 lg:col-span-2">
			<Avatar name={p.name} size="lg" />
			<div class="grid flex-1 grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
				<div><p class="text-xs text-slate-500">Date of birth</p><p class="font-medium">{date(p.dob)}</p></div>
				<div><p class="text-xs text-slate-500">Blood group / genotype</p><p class="font-medium">{p.bloodGroup ?? '—'} / {p.genotype ?? '—'}</p></div>
				<div><p class="text-xs text-slate-500">Email</p><p class="truncate font-medium">{p.email ?? '—'}</p></div>
				<div class="col-span-2 sm:col-span-3"><p class="text-xs text-rose-600">Allergies</p><p class="font-medium text-rose-800">{p.allergies || 'None recorded'}</p></div>
			</div>
		</div>
		<div class="card card-pad"><p class="text-sm text-slate-500">Encounters</p><p class="text-2xl font-extrabold">{d.visits.length} <span class="text-sm font-medium text-slate-400">visits</span> · {d.admissions.length} <span class="text-sm font-medium text-slate-400">admissions</span></p></div>
		<div class="card card-pad"><p class="text-sm text-slate-500">Outstanding balance</p><p class={['text-2xl font-extrabold', balance > 0 ? 'text-rose-600' : 'text-emerald-600']}>{naira(balance, 0)}</p></div>
	</div>

	{#if d.enrolments.length}
		<div class="mb-6 grid gap-3 md:grid-cols-2">
			{#each d.enrolments as e (e._id)}
				<div class="card card-pad flex items-start gap-3">
					<span class="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><ShieldCheck size={18} /></span>
					<div class="flex-1"><p class="font-semibold">{e.hmoName}</p><p class="text-xs text-slate-500">{e.planName} · <span class="mono">{e.enroleeNo}</span> · {label(MEMBERSHIP, e.membership)}</p><p class="text-xs text-slate-500">Valid {date(e.validFrom)} – {date(e.validTo)}</p></div>
					<Badge tone={tone(ENROLMENT_STATUS, e.status)}>{label(ENROLMENT_STATUS, e.status)}</Badge>
				</div>
			{/each}
		</div>
	{/if}

	<div class="mb-4"><Tabs bind:value={tab} tabs={[
		{ id: 'visits', label: 'Out-patient visits', count: d.visits.length },
		{ id: 'admissions', label: 'Admissions', count: d.admissions.length },
		{ id: 'rx', label: 'Prescriptions', count: d.prescriptions.length },
		{ id: 'labs', label: 'Lab results', count: d.orders.length },
		{ id: 'bills', label: 'Bills', count: d.bills.length },
		{ id: 'notes', label: 'Notes', count: d.notes.length },
		{ id: 'appts', label: 'Appointments', count: d.appointments.length }
	]} /></div>

	<div class="card">
		{#if tab === 'visits'}
			{#each d.visits as v (v._id)}
				<a href="/hospital/opd/{v._id}" class="flex items-center gap-4 border-b border-slate-100 p-4 last:border-0 hover:bg-slate-50">
					<Stethoscope size={18} class="text-brand-500" />
					<div class="flex-1"><p class="text-sm font-semibold">{v.diagnoses?.join(', ') || v.complaints || VISIT_TYPES[v.type]}</p><p class="text-xs text-slate-500">{dateTime(v._creationTime)} · {v.department} · {v.doctorName ?? '—'} · {PAYERS[v.payer]}</p></div>
					<Badge tone={tone(VISIT_STATUS, v.status)}>{label(VISIT_STATUS, v.status)}</Badge>
				</a>
			{:else}<p class="p-6 text-sm text-slate-500">No visits yet.</p>{/each}
		{:else if tab === 'admissions'}
			{#each d.admissions as a (a._id)}
				<a href="/hospital/ipd/{a._id}" class="flex items-center gap-4 border-b border-slate-100 p-4 last:border-0 hover:bg-slate-50">
					<BedDouble size={18} class="text-violet-500" />
					<div class="flex-1"><p class="text-sm font-semibold">{a.reason}</p><p class="text-xs text-slate-500">{a.admissionNo} · {a.wardName} · {dateTime(a.admittedAt)}{a.dischargedAt ? ` → ${dateTime(a.dischargedAt)}` : ''}</p></div>
					<Badge tone={tone(ADMISSION_STATUS, a.status)}>{label(ADMISSION_STATUS, a.status)}</Badge>
				</a>
			{:else}<p class="p-6 text-sm text-slate-500">Never admitted.</p>{/each}
		{:else if tab === 'rx'}
			{#each d.prescriptions as r (r._id)}
				<a href="/hospital/pharmacy/prescriptions?rx={r._id}" class="flex items-center gap-4 border-b border-slate-100 p-4 last:border-0 hover:bg-slate-50">
					<Pill size={18} class="text-violet-500" />
					<div class="flex-1"><p class="text-sm font-semibold">{r.items.map((i) => `${i.name} ${i.dosage} ${i.frequency.toUpperCase()} × ${i.days}d`).join(' · ')}</p><p class="text-xs text-slate-500">{r.rxNo} · {r.prescriberName} · {dateTime(r._creationTime)}</p></div>
					<Badge tone={tone(RX_STATUS, r.status)}>{label(RX_STATUS, r.status)}</Badge>
				</a>
			{:else}<p class="p-6 text-sm text-slate-500">No prescriptions.</p>{/each}
		{:else if tab === 'labs'}
			{#each d.orders as o (o._id)}
				<a href="/hospital/labs/{o._id}" class="flex items-center gap-4 border-b border-slate-100 p-4 last:border-0 hover:bg-slate-50">
					<FlaskConical size={18} class="text-brand-500" />
					<div class="flex-1"><p class="text-sm font-semibold">{o.items.map((i) => i.name).join(', ')}</p><p class="text-xs text-slate-500">{o.orderNo} · {o.practitioner?.fullName} · {dateTime(o._creationTime)}</p></div>
					<Badge tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].label}</Badge>
				</a>
			{:else}<p class="p-6 text-sm text-slate-500">No hospital lab requests.</p>{/each}
		{:else if tab === 'bills'}
			{#each d.bills as b (b._id)}
				<a href="/hospital/billing?bill={b._id}" class="flex items-center gap-4 border-b border-slate-100 p-4 last:border-0 hover:bg-slate-50">
					<Receipt size={18} class="text-amber-500" />
					<div class="flex-1"><p class="text-sm font-semibold">{b.billNo} · {naira(b.subtotal, 0)}</p><p class="text-xs text-slate-500">{PAYERS[b.payer]} · patient pays {naira(b.patientTotal, 0)} · paid {naira(b.amountPaid, 0)}{b.status !== 'void' && b.amountPaid > b.patientTotal ? ` · refund due ${naira(b.amountPaid - b.patientTotal, 0)}` : ''}{b.coveredTotal ? ` · insurer ${naira(b.coveredTotal, 0)}` : ''}</p></div>
					<Badge tone={tone(BILL_STATUS, b.status)}>{label(BILL_STATUS, b.status)}</Badge>
				</a>
			{:else}<p class="p-6 text-sm text-slate-500">No bills.</p>{/each}
		{:else if tab === 'notes'}
			<div class="space-y-3 p-4">
				{#each d.notes as n (n._id)}<div class="rounded-2xl bg-slate-50 p-3"><p class="text-xs text-slate-500"><b class="text-slate-700">{n.authorName}</b> · {label(NOTE_KINDS, n.kind)} · {dateTime(n._creationTime)}</p><p class="mt-1 text-sm whitespace-pre-line">{n.body}</p></div>{:else}<p class="text-sm text-slate-500">No notes.</p>{/each}
			</div>
		{:else}
			{#each d.appointments as a (a._id)}
				<div class="flex items-center gap-4 border-b border-slate-100 p-4 last:border-0">
					<CalendarClock size={18} class="text-sky-500" />
					<div class="flex-1"><p class="text-sm font-semibold">{dateTime(a.scheduledAt)} · {a.type}</p><p class="text-xs text-slate-500">{a.appointmentNo} · {a.department}{a.reason ? ` · ${a.reason}` : ''}</p></div>
					<Badge tone={tone(APPOINTMENT_STATUS, a.status)}>{label(APPOINTMENT_STATUS, a.status)}</Badge>
				</div>
			{:else}<p class="p-6 text-sm text-slate-500">No appointments.</p>{/each}
		{/if}
	</div>
{/if}
