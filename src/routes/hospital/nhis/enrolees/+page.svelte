<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { BadgeCheck, CheckCircle2, Plus, ShieldCheck, XCircle } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { date, dateTime, naira, todayISO } from '#lib/utils/format.ts';
	import { ENROLMENT_STATUS, HOSPITAL_NAME, MEMBERSHIP, label, tone } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import SearchInput from '#lib/components/ui/SearchInput.svelte';
	import PatientPicker, { type PickedPatient } from '#lib/components/domain/PatientPicker.svelte';
	import NewPatientModal from '#lib/components/hospital/NewPatientModal.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const canEnrol = $derived(['super_admin', 'hospital_admin', 'nhis_officer', 'records_officer'].includes(viewer().role));
	let hmoId = $state('');
	const q = useQuery(api.hospital.nhis.enrolees, () => withToken({ hmoId: (hmoId || undefined) as Id<'hmos'> | undefined }));
	const hmos = useQuery(api.hospital.nhis.hmos, () => withToken());
	let term = $state('');
	let status = $state('');
	const rows = $derived((q.data ?? []).filter((e) => (!status || e.status === status) && (!term || `${e.patientName} ${e.patientNo} ${e.enroleeNo} ${e.employer ?? ''}`.toLowerCase().includes(term.toLowerCase()))));

	// Eligibility
	let enroleeNo = $state('');
	let lookup = $state('');
	const v = useQuery(api.hospital.nhis.verify, () => (lookup ? { token: tok(), enroleeNo: lookup } : 'skip'));
	const check = (e?: SubmitEvent) => { e?.preventDefault(); lookup = enroleeNo.trim(); };
	const markVerified = (id: Id<'enrolments'>) => client.mutation(api.hospital.nhis.markVerified, { token: tok(), id }).then(() => toast.success('Verification logged')).catch((e) => toast.error(e));

	// Enrol
	const blank = () => ({ id: '', enroleeNo: '', hmoId: '', planId: '', membership: 'principal' as keyof typeof MEMBERSHIP, principalNo: '', employer: '', primaryFacility: HOSPITAL_NAME, validFrom: todayISO(), validTo: `${new Date().getFullYear()}-12-31`, status: 'active' as keyof typeof ENROLMENT_STATUS });
	let form = $state(blank());
	let patient = $state<PickedPatient | null>(null);
	let open = $state(false);
	let newOpen = $state(false);
	let busy = $state(false);
	const plans = $derived((hmos.data ?? []).find((h) => h._id === form.hmoId)?.plans.filter((p) => p.active) ?? []);
	type Row = NonNullable<typeof q.data>[number];
	function edit(e: Row) {
		form = { id: e._id, enroleeNo: e.enroleeNo, hmoId: e.hmoId, planId: e.planId, membership: e.membership, principalNo: '', employer: e.employer ?? '', primaryFacility: e.primaryFacility, validFrom: e.validFrom, validTo: e.validTo, status: e.status };
		patient = { _id: e.patientId, name: e.patientName, patientNo: e.patientNo, gender: e.patientGender, dob: e.patientDob, phone: e.patientPhone, source: 'hospital' } as unknown as PickedPatient;
		open = true;
	}
	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!patient) return toast.error('Select the patient.');
		busy = true;
		try {
			const { id, principalNo, employer, ...rest } = form;
			await client.mutation(api.hospital.nhis.enrol, { token: tok(), id: (id || undefined) as Id<'enrolments'> | undefined, patientId: patient._id as Id<'patients'>, ...rest, hmoId: rest.hmoId as Id<'hmos'>, planId: rest.planId as Id<'insurancePlans'>, principalNo: principalNo || undefined, employer: employer || undefined });
			toast.success('Enrolment saved');
			open = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Enrolees · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="NHIS & Insurance" title="Enrolees & eligibility" subtitle="Patients covered by NHIA, state schemes and HMOs. Check eligibility at every visit.">
	{#snippet actions()}{#if canEnrol}<button class="btn btn-primary" onclick={() => { form = blank(); patient = null; open = true; }}><Plus size={16} /> Register enrolee</button>{/if}{/snippet}
</PageHeader>

<section class="card card-pad mb-6">
	<p class="section-title mb-3 flex items-center gap-2"><BadgeCheck size={18} class="text-emerald-600" /> Eligibility check</p>
	<form class="flex flex-wrap gap-2" onsubmit={check}>
		<input class="input mono max-w-sm uppercase" bind:value={enroleeNo} placeholder="Enter NHIS / HMO enrolee number" />
		<button class="btn btn-primary">Verify</button>
	</form>
	{#if lookup && v.data}
		{const r = $derived(v.data)}
		{#if !r.found}
			<div class="mt-4 flex items-center gap-2 rounded-2xl bg-rose-50 p-4 text-sm text-rose-800"><XCircle size={18} /> No enrolee with number <b class="mono">{r.enroleeNo}</b> is registered here. Confirm with the HMO, then register them.</div>
		{:else}
			<div class={['mt-4 rounded-2xl p-4', r.eligible ? 'bg-emerald-50' : 'bg-amber-50']}>
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div class="flex items-center gap-3">
						{#if r.eligible}<CheckCircle2 size={28} class="text-emerald-600" />{:else}<XCircle size={28} class="text-amber-600" />{/if}
						<div>
							<p class="text-lg font-bold">{r.eligible ? 'Eligible for care' : 'Not eligible today'}</p>
							<p class="text-sm"><a class="font-semibold hover:text-brand-600" href="/hospital/patients/{r.patientId}">{r.patientName}</a> · {r.patientNo} · <span class="mono">{r.enroleeNo}</span> · {label(MEMBERSHIP, r.membership)}{r.principalNo ? ` of ${r.principalNo}` : ''}</p>
							<p class="text-sm text-slate-600">{r.hmoName} · {r.planName} · {r.scheme}</p>
							<p class="text-xs text-slate-500">Valid {date(r.validFrom)} – {date(r.validTo)} · primary facility {r.primaryFacility}</p>
						</div>
					</div>
					<button class="btn btn-outline btn-sm" onclick={() => markVerified(r._id)}>Log verification</button>
				</div>
				{#if r.reasons.length}<ul class="mt-3 list-disc pl-6 text-sm text-amber-800">{#each r.reasons as x (x)}<li>{x}</li>{/each}</ul>{/if}
				{#if r.plan}
					<div class="mt-3 flex flex-wrap gap-2 text-xs">
						{#each Object.entries(r.plan.coverage) as [k, on] (k)}<span class={['chip', on && 'chip-active']}>{on ? '✓' : '✕'} {k}</span>{/each}
						<span class="chip">Drug co-pay {r.plan.drugCopayPercent}%</span>
						<span class="chip">PA above {naira(r.plan.paRequiredAbove, 0)}</span>
						{#if r.plan.annualLimit}<span class="chip">Used {naira(r.usedThisYear, 0)} of {naira(r.plan.annualLimit, 0)}</span>{/if}
					</div>
				{/if}
				{#if r.dependants.length}<p class="mt-3 text-xs text-slate-600">Dependants: {r.dependants.map((x) => `${x.patientName} (${x.enroleeNo})`).join(', ')}</p>{/if}
				{#if r.lastVerifiedAt}<p class="mt-1 text-[11px] text-slate-400">Last verified {dateTime(r.lastVerifiedAt)} by {r.lastVerifiedBy}</p>{/if}
			</div>
		{/if}
	{/if}
</section>

<div class="card">
	<div class="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
		<select class="input select w-56" bind:value={hmoId}><option value="">All insurers</option>{#each hmos.data ?? [] as h (h._id)}<option value={h._id}>{h.name}</option>{/each}</select>
		<select class="input select w-44" bind:value={status}><option value="">Any status</option>{#each Object.entries(ENROLMENT_STATUS) as [k, s] (k)}<option value={k}>{s.label}</option>{/each}</select>
		<SearchInput bind:value={term} placeholder="Name, enrolee no. or employer" class="ml-auto w-full sm:w-72" />
	</div>
	{#if q.isLoading}<Loading rows={5} />{:else if !rows.length}<EmptyState title="No enrolees" icon={ShieldCheck} />{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Enrolee</th><th>Number</th><th>Insurer / plan</th><th>Membership</th><th>Valid</th><th>Status</th>{#if canEnrol}<th></th>{/if}</tr></thead>
				<tbody>
					{#each rows as e (e._id)}
						<tr>
							<td><a href="/hospital/patients/{e.patientId}" class="flex items-center gap-3"><Avatar name={e.patientName} size="sm" /><div><p class="font-semibold hover:text-brand-600">{e.patientName}</p><p class="text-[11px] text-slate-500">{e.patientNo}{e.employer ? ` · ${e.employer}` : ''}</p></div></a></td>
							<td class="mono text-xs font-semibold">{e.enroleeNo}</td>
							<td class="text-sm">{e.hmoName}<p class="text-[11px] text-slate-500">{e.planName}</p></td>
							<td class="text-sm">{label(MEMBERSHIP, e.membership)}</td>
							<td class="text-sm">{date(e.validTo)}{#if !e.live && e.status === 'active'}<p class="text-[11px] text-rose-600">Outside cover dates</p>{/if}</td>
							<td><Badge tone={tone(ENROLMENT_STATUS, e.status)}>{label(ENROLMENT_STATUS, e.status)}</Badge></td>
							{#if canEnrol}<td class="text-right"><button class="btn btn-ghost btn-sm" onclick={() => edit(e)}>Edit</button></td>{/if}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<Modal bind:open title={form.id ? 'Edit enrolment' : 'Register enrolee'} subtitle="Details from the patient’s NHIS / HMO card." size="lg">
	<form id="enrol" class="grid gap-4 sm:grid-cols-2" onsubmit={save}>
		<Field label="Patient" required class="sm:col-span-2">{#if form.id}<p class="font-semibold">{patient?.name}</p>{:else}<PatientPicker bind:value={patient} onnew={() => (newOpen = true)} />{/if}</Field>
		<Field label="Enrolee number" required><input class="input mono uppercase" bind:value={form.enroleeNo} required /></Field>
		<Field label="Status" required><select class="input select" bind:value={form.status}>{#each Object.entries(ENROLMENT_STATUS) as [k, s] (k)}<option value={k}>{s.label}</option>{/each}</select></Field>
		<Field label="Insurer" required><select class="input select" bind:value={form.hmoId} required onchange={() => (form.planId = '')}><option value="">Select…</option>{#each (hmos.data ?? []).filter((h) => h.active) as h (h._id)}<option value={h._id}>{h.name}</option>{/each}</select></Field>
		<Field label="Plan" required><select class="input select" bind:value={form.planId} required><option value="">Select…</option>{#each plans as p (p._id)}<option value={p._id}>{p.name}</option>{/each}</select></Field>
		<Field label="Membership" required><select class="input select" bind:value={form.membership}>{#each Object.entries(MEMBERSHIP) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></Field>
		{#if form.membership !== 'principal'}<Field label="Principal’s enrolee number" required><input class="input mono uppercase" bind:value={form.principalNo} /></Field>{:else}<Field label="Employer / group"><input class="input" bind:value={form.employer} /></Field>{/if}
		<Field label="Primary healthcare facility" required class="sm:col-span-2"><input class="input" bind:value={form.primaryFacility} required /></Field>
		<Field label="Valid from" required><input class="input" type="date" bind:value={form.validFrom} required /></Field>
		<Field label="Valid to" required><input class="input" type="date" bind:value={form.validTo} required /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button><button class="btn btn-primary" form="enrol" disabled={busy}>Save enrolment</button>{/snippet}
</Modal>
<NewPatientModal bind:open={newOpen} oncreated={(p) => (patient = p)} />
