<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { page } from '$app/state';
	import { KeyRound, Plus } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { dateTime, naira } from '#lib/utils/format.ts';
	import { DIAGNOSES, PA_STATUS, label, tone } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import PatientPicker, { type PickedPatient } from '#lib/components/domain/PatientPicker.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const canDecide = $derived(['super_admin', 'hospital_admin', 'nhis_officer'].includes(viewer().role));
	const q = useQuery(api.hospital.nhis.preauths, () => withToken({}));
	let tab = $state('requested');
	const rows = $derived(q.data ?? []);
	const filtered = $derived(rows.filter((p) => tab === 'all' || p.status === tab));
	type Row = (typeof rows)[number];

	// Request
	let reqOpen = $state(page.url.searchParams.has('new'));
	let patient = $state<PickedPatient | null>(null);
	const cover = useQuery(api.hospital.nhis.forPatient, () => (patient ? { token: tok(), patientId: patient._id as Id<'patients'> } : 'skip'));
	let form = $state({ enrolmentId: page.url.searchParams.get('enrolment') ?? '', service: '', diagnosis: '', estimatedCost: 0, justification: '' });
	$effect(() => {
		const live = cover.data?.find((e) => e.live);
		if (live && !form.enrolmentId) form.enrolmentId = live._id;
	});
	let busy = $state(false);
	async function request(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			const r = await client.mutation(api.hospital.nhis.requestPA, { token: tok(), enrolmentId: form.enrolmentId as Id<'enrolments'>, service: form.service, diagnosis: form.diagnosis, estimatedCost: Number(form.estimatedCost), justification: form.justification || undefined });
			toast.success(`Request ${r.paNo} logged — send it to the HMO`);
			reqOpen = false;
			patient = null;
			form = { enrolmentId: '', service: '', diagnosis: '', estimatedCost: 0, justification: '' };
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}

	// Decide
	let deciding = $state<{ row: Row; approve: boolean } | null>(null);
	let dec = $state({ code: '', approvedAmount: 0, validDays: 7, note: '' });
	async function decide(e: SubmitEvent) {
		e.preventDefault();
		if (!deciding) return;
		busy = true;
		try {
			await client.mutation(api.hospital.nhis.decidePA, { token: tok(), id: deciding.row._id, approve: deciding.approve, code: dec.code || undefined, approvedAmount: deciding.approve ? Number(dec.approvedAmount) : undefined, validDays: Number(dec.validDays), note: dec.note || undefined });
			toast.success(deciding.approve ? 'PA approved' : 'PA denial recorded');
			deciding = null;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Pre-authorisations · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="NHIS & Insurance" title="Pre-authorisation (PA) codes" info="Request a PA before admission, surgery or a costly service. Record the code the HMO gives you; billing uses it on the claim." subtitle="Admissions, surgery and costly services need an HMO authorisation code before care is given.">
	{#snippet actions()}<button class="btn btn-primary" onclick={() => (reqOpen = true)}><Plus size={16} /> Request PA</button>{/snippet}
</PageHeader>

<div class="card">
	<div class="border-b border-slate-100 p-4"><Tabs bind:value={tab} tabs={[...Object.entries(PA_STATUS).map(([k, s]) => ({ id: k, label: s.label, count: rows.filter((r) => r.status === k).length })), { id: 'all', label: 'All', count: rows.length }]} /></div>
	{#if q.isLoading}<Loading rows={5} />{:else if !filtered.length}<EmptyState title="No requests" icon={KeyRound} />{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Request</th><th>Patient</th><th>Insurer</th><th>Service / diagnosis</th><th class="text-right">Estimate</th><th>Code</th><th>Status</th><th></th></tr></thead>
				<tbody>
					{#each filtered as p (p._id)}
						<tr>
							<td><p class="mono text-xs font-semibold">{p.paNo}</p><p class="text-[11px] text-slate-500">{dateTime(p._creationTime)} · {p.requestedByName}</p></td>
							<td><p class="font-semibold">{p.patientName}</p><p class="mono text-[11px] text-slate-500">{p.enroleeNo}</p></td>
							<td class="text-sm">{p.hmoName}</td>
							<td class="max-w-64 text-sm"><b>{p.service}</b><p class="text-[11px] text-slate-500">{p.diagnosis}</p>{#if p.justification}<p class="text-[11px] text-slate-400">{p.justification}</p>{/if}</td>
							<td class="text-right">{naira(p.estimatedCost, 0)}{#if p.approvedAmount != null}<p class="text-[11px] text-emerald-700">Approved {naira(p.approvedAmount, 0)}</p>{/if}</td>
							<td>{#if p.code}<span class="mono text-xs font-bold text-emerald-700">{p.code}</span>{#if p.validUntil}<p class="text-[11px] text-slate-400">to {dateTime(p.validUntil)}</p>{/if}{:else}—{/if}{#if p.decisionNote}<p class="text-[11px] text-slate-500">{p.decisionNote}</p>{/if}</td>
							<td><Badge tone={tone(PA_STATUS, p.status)}>{label(PA_STATUS, p.status)}</Badge></td>
							<td class="text-right whitespace-nowrap">
								{#if canDecide && p.status === 'requested'}
									<button class="btn btn-success btn-sm" onclick={() => { deciding = { row: p, approve: true }; dec = { code: '', approvedAmount: p.estimatedCost, validDays: 7, note: '' }; }}>Approve</button>
									<button class="btn btn-ghost btn-sm text-rose-600" onclick={() => { deciding = { row: p, approve: false }; dec = { code: '', approvedAmount: 0, validDays: 7, note: '' }; }}>Deny</button>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<Modal bind:open={reqOpen} title="Request pre-authorisation" subtitle="Logs the request; the NHIS desk sends it to the HMO and records the code." size="lg">
	<form id="pa" class="space-y-4" onsubmit={request}>
		<Field label="Patient" required><PatientPicker bind:value={patient} /></Field>
		{#if patient}
			<Field label="Insurance cover" required>
				{#if cover.data?.length}
					<select class="input select" bind:value={form.enrolmentId} required><option value="">Select…</option>{#each cover.data as e (e._id)}<option value={e._id} disabled={!e.live}>{e.hmoName} · {e.planName} · {e.enroleeNo}{e.live ? '' : ' (not active)'}</option>{/each}</select>
				{:else}<p class="text-sm text-rose-600">This patient has no insurance on file. <a class="font-semibold text-brand-600" href="/hospital/nhis/enrolees">Register them first →</a></p>{/if}
			</Field>
		{/if}
		<Field label="Service requiring authorisation" required><input class="input" bind:value={form.service} required placeholder="e.g. Admission (5 days), Caesarean section, CT brain" /></Field>
		<div class="grid gap-4 sm:grid-cols-2">
			<Field label="Diagnosis" required><input class="input" list="pa-dx" bind:value={form.diagnosis} required /><datalist id="pa-dx">{#each DIAGNOSES as d (d)}<option value={d}></option>{/each}</datalist></Field>
			<Field label="Estimated cost (₦)" required><input class="input" type="number" min="1" bind:value={form.estimatedCost} required /></Field>
		</div>
		<Field label="Clinical justification"><textarea class="input" bind:value={form.justification}></textarea></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (reqOpen = false)}>Cancel</button><button class="btn btn-primary" form="pa" disabled={busy}>Log request</button>{/snippet}
</Modal>

<Modal open={!!deciding} onclose={() => (deciding = null)} title={deciding?.approve ? `Approve ${deciding?.row.paNo}` : `Deny ${deciding?.row.paNo ?? ''}`} subtitle="Record the decision the HMO gave." size="sm">
	<form id="dec" class="space-y-4" onsubmit={decide}>
		{#if deciding?.approve}
			<Field label="PA code from the HMO" hint="Leave blank to generate one for this demo."><input class="input mono uppercase" bind:value={dec.code} /></Field>
			<Field label="Approved amount (₦)" required><input class="input" type="number" min="0" bind:value={dec.approvedAmount} /></Field>
			<Field label="Valid for (days)"><input class="input" type="number" min="1" max="90" bind:value={dec.validDays} /></Field>
		{/if}
		<Field label={deciding?.approve ? 'Note' : 'Reason given by the HMO'} required={!deciding?.approve}><input class="input" bind:value={dec.note} /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (deciding = null)}>Cancel</button><button class={['btn', deciding?.approve ? 'btn-success' : 'btn-danger']} form="dec" disabled={busy}>{deciding?.approve ? 'Approve' : 'Record denial'}</button>{/snippet}
</Modal>
