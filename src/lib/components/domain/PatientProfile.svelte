<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Activity, ClipboardList, FileChartColumn, KeyRound, Mail, Pencil, Phone, Plus, Receipt, ShieldCheck } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { SOURCES } from '#convex/lib/constants.ts';
	import { pickPatient, compact } from '#lib/forms.ts';
	import { age, date, dateTime, naira } from '#lib/utils/format.ts';
	import Avatar from '../ui/Avatar.svelte';
	import Badge from '../ui/Badge.svelte';
	import Tabs from '../ui/Tabs.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import Modal from '../ui/Modal.svelte';
	import Loading from '../ui/Loading.svelte';
	import EmptyState from '../ui/EmptyState.svelte';
	import PageHeader from '../ui/PageHeader.svelte';
	import PatientFields from './PatientFields.svelte';
	import CredentialsModal from './CredentialsModal.svelte';

	let { id, portal, back }: { id?: string; portal: 'lab' | 'clinic' | 'patient'; back?: string } = $props();
	const client = useConvexClient();
	const q = useQuery(api.patients.get, () => ({ token: tok(), id: id as Id<'patients'> | undefined }));
	const p = $derived(q.data?.patient);
	const orderBase = $derived(portal === 'lab' ? '/lab/orders' : portal === 'clinic' ? '/clinic/requests' : '/patient/reports');

	let tab = $state('history');
	let editOpen = $state(false);
	let form = $state(pickPatient({}));
	let busy = $state(false);
	let creds = $state<{ email: string; password: string } | null>(null);
	let credsOpen = $state(false);

	function startEdit() {
		form = pickPatient(p ?? {});
		editOpen = true;
	}
	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await client.mutation(api.patients.update, { token: tok(), id: p!._id, ...compact(form), consentToMessaging: form.consentToMessaging });
			toast.success('Patient record updated');
			editOpen = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	async function portalAccess() {
		busy = true;
		try {
			creds = await client.mutation(api.patients.createPortalAccount, { token: tok(), id: p!._id });
			credsOpen = true;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	const vitalsLabel: Record<string, string> = { bp: 'BP (mmHg)', pulse: 'Pulse (bpm)', temp: 'Temp (°C)', respRate: 'Resp. rate', spo2: 'SpO₂ (%)', weight: 'Weight (kg)', height: 'Height (cm)' };
</script>

<svelte:head><title>{p ? `${p.name} · GBridge` : 'Patient · GBridge'}</title></svelte:head>

{#if q.isLoading || !p}
	<Loading />
{:else}
	{#if portal !== 'patient'}
		<PageHeader title={p.name} back={back} eyebrow="Patient record">
			{#snippet actions()}
				{#if portal === 'lab' && !p.hasPortal}<button class="btn btn-outline" onclick={portalAccess} disabled={busy}><KeyRound size={16} /> Create portal login</button>{/if}
				<button class="btn btn-outline" onclick={startEdit}><Pencil size={16} /> Edit</button>
				<a class="btn btn-primary" href="{portal === 'lab' ? '/lab/orders/new' : '/clinic/requests/new'}?patient={p._id}"><Plus size={16} /> New test request</a>
			{/snippet}
		</PageHeader>
	{:else}
		<PageHeader title="My profile" eyebrow="My care" subtitle="Your details as GBridge holds them. Ask the front desk to correct anything that is wrong." />
	{/if}

	<div class="grid grid-cols-1 gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
		<aside class="space-y-6">
			<section class="card overflow-hidden">
				<div class="gradient-card px-6 pt-6 pb-14 text-white">
					<p class="text-xs font-semibold text-white/70">GBridge Patient ID</p>
					<p class="font-mono text-lg font-bold">{p.patientNo}</p>
				</div>
				<div class="-mt-10 px-6 pb-6">
					<div class="rounded-full ring-4 ring-white inline-block"><Avatar name={p.name} size="xl" /></div>
					<p class="mt-3 text-lg font-extrabold text-slate-900 uppercase">{p.name}</p>
					<p class="text-sm text-slate-500">{p.gender} · {age(p.dob)} · born {date(p.dob)}</p>
					<div class="mt-3 flex flex-wrap gap-2">
						<Badge tone="brand">{SOURCES[p.source as keyof typeof SOURCES]}</Badge>
						{#if p.hasPortal}<Badge tone="emerald" dot>Portal active</Badge>{/if}
						{#if p.consentToMessaging}<Badge tone="emerald">WhatsApp consent</Badge>{/if}
					</div>
					<dl class="mt-5 space-y-3 text-sm">
						<div class="flex items-center gap-3"><Phone size={15} class="text-slate-400" /><span>{p.phone}{p.whatsapp && p.whatsapp !== p.phone ? ` · WA ${p.whatsapp}` : ''}</span></div>
						<div class="flex items-center gap-3"><Mail size={15} class="text-slate-400" /><span class="truncate">{p.email ?? '—'}</span></div>
						{#if p.clinicName}<div class="flex items-center gap-3"><ShieldCheck size={15} class="text-slate-400" /><span>{p.clinicName}</span></div>{/if}
					</dl>
				</div>
			</section>
			<section class="card card-pad">
				<h3 class="section-title mb-4">Medical summary</h3>
				<dl class="grid grid-cols-2 gap-4 text-sm">
					<div><dt class="text-[11px] text-slate-400">Blood group</dt><dd class="font-bold">{p.bloodGroup ?? '—'}</dd></div>
					<div><dt class="text-[11px] text-slate-400">Genotype</dt><dd class="font-bold">{p.genotype ?? '—'}</dd></div>
					<div class="col-span-2"><dt class="text-[11px] text-slate-400">Allergies</dt><dd class="font-medium">{p.allergies ?? 'None recorded'}</dd></div>
					<div class="col-span-2"><dt class="text-[11px] text-slate-400">Chronic conditions</dt><dd class="font-medium">{p.chronicConditions ?? 'None recorded'}</dd></div>
					<div class="col-span-2"><dt class="text-[11px] text-slate-400">Next of kin</dt><dd class="font-medium">{p.nokName ?? '—'} {p.nokRelationship ? `(${p.nokRelationship})` : ''} {p.nokPhone ?? ''}</dd></div>
					<div class="col-span-2"><dt class="text-[11px] text-slate-400">Address</dt><dd class="font-medium">{p.address ?? '—'} {p.state ?? ''}</dd></div>
				</dl>
			</section>
		</aside>

		<div class="space-y-6">
			<div class="grid gap-4 sm:grid-cols-3">
				<div class="card p-5"><p class="text-xs text-slate-500">Test requests</p><p class="text-2xl font-extrabold">{q.data!.orders.length}</p></div>
				<div class="card p-5"><p class="text-xs text-slate-500">Certified reports</p><p class="text-2xl font-extrabold">{q.data!.reports.length}</p></div>
				<div class="card p-5"><p class="text-xs text-slate-500">Outstanding</p><p class="text-2xl font-extrabold">{naira(q.data!.invoices.filter((i) => i.status !== 'void').reduce((s, i) => s + i.total - i.amountPaid, 0))}</p></div>
			</div>
			<div class="card card-pad">
				<Tabs bind:value={tab} tabs={[{ id: 'history', label: 'Test history', count: q.data!.orders.length }, { id: 'reports', label: 'Reports', count: q.data!.reports.length }, { id: 'billing', label: 'Invoices', count: q.data!.invoices.length }, ...(portal !== 'clinic' ? [{ id: 'vitals', label: 'Consultations & vitals', count: q.data!.encounters.length }] : [])]} />
				<div class="mt-5">
					{#if tab === 'history'}
						{#each q.data!.orders as o (o._id)}
							<a href="{orderBase}/{o._id}" class="mb-3 flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 p-4 transition hover:border-brand-300 hover:bg-brand-50/30">
								<span class="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-600"><ClipboardList size={18} /></span>
								<div class="min-w-0 flex-1">
									<p class="font-mono text-xs text-slate-500">{o.orderNo}</p>
									<p class="truncate text-sm font-semibold text-slate-800">{o.items.map((i) => i.name).join(', ')}</p>
									<p class="text-[11px] text-slate-400">{dateTime(o._creationTime)} · {o.practitioner?.fullName ?? 'Walk-in'}</p>
								</div>
								<div class="text-right"><StatusBadge status={o.status} /><p class="mt-1 text-sm font-bold">{naira(o.total)}</p></div>
							</a>
						{:else}
							<EmptyState icon={ClipboardList} title="No test requests yet" />
						{/each}
					{:else if tab === 'reports'}
						{#each q.data!.reports as r (r._id)}
							<a href="/r/{r.verificationCode}" class="mb-3 flex items-center gap-4 rounded-2xl border border-slate-200 p-4 hover:border-brand-300">
								<span class="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><FileChartColumn size={18} /></span>
								<div class="flex-1"><p class="font-semibold">{r.reportNo}</p><p class="text-xs text-slate-500">Certified by {r.certifiedBy.name} · {dateTime(r.certifiedAt)}</p></div>
								<span class="text-xs font-semibold text-brand-600">View & download →</span>
							</a>
						{:else}
							<EmptyState icon={FileChartColumn} title="No certified reports yet" />
						{/each}
					{:else if tab === 'billing'}
						{#each q.data!.invoices as inv (inv._id)}
							<div class="mb-3 flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 p-4">
								<span class="grid size-10 place-items-center rounded-xl bg-green-50 text-green-600"><Receipt size={18} /></span>
								<div class="flex-1"><p class="font-semibold">{inv.invoiceNo}</p><p class="text-xs text-slate-500">Issued {date(inv._creationTime)} · due {date(inv.dueDate)}</p></div>
								<div class="text-right"><p class="font-bold">{naira(inv.total)}</p><Badge tone={inv.status === 'paid' ? 'emerald' : inv.status === 'void' ? 'slate' : 'rose'}>{inv.status}</Badge></div>
								{#if inv.status !== 'paid' && inv.status !== 'void' && inv.billTo === 'patient'}<a class="btn btn-solid btn-sm" href="/pay/{inv.payToken}?from=app">Pay</a>{/if}
							</div>
						{:else}
							<EmptyState icon={Receipt} title="No invoices yet" />
						{/each}
					{:else}
						{#each q.data!.encounters as e (e._id)}
							<div class="mb-3 rounded-2xl border border-slate-200 p-4">
								<div class="flex items-center justify-between"><p class="flex items-center gap-2 text-sm font-semibold"><Activity size={16} class="text-rose-500" /> Consultation · {dateTime(e._creationTime)}</p><span class="text-xs text-slate-500">{e.attendedByName}</span></div>
								<div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
									{#each Object.entries(e.vitals).filter(([, v]) => v) as [k, v] (k)}
										<div class="rounded-xl bg-slate-50 px-3 py-2"><p class="text-[10px] text-slate-400">{vitalsLabel[k]}</p><p class="font-bold">{v}</p></div>
									{/each}
								</div>
								{#if e.complaints}<p class="mt-3 text-sm"><span class="font-semibold">Complaints:</span> {e.complaints}</p>{/if}
								{#if e.findings}<p class="text-sm"><span class="font-semibold">Findings:</span> {e.findings}</p>{/if}
								{#if e.provisionalDiagnosis}<p class="text-sm"><span class="font-semibold">Diagnosis:</span> {e.provisionalDiagnosis}</p>{/if}
								{#if e.plan}<p class="text-sm"><span class="font-semibold">Plan:</span> {e.plan}</p>{/if}
							</div>
						{:else}
							<EmptyState icon={Activity} title="No consultations recorded" body="Walk-in vitals and clinical assessments appear here." />
						{/each}
					{/if}
				</div>
			</div>
		</div>
	</div>

	<Modal bind:open={editOpen} title="Edit patient record" size="lg">
		<form id="edit-patient" onsubmit={save}><PatientFields bind:value={form} /></form>
		{#snippet footer()}
			<button class="btn btn-outline" onclick={() => (editOpen = false)}>Cancel</button>
			<button class="btn btn-primary" form="edit-patient" disabled={busy}>Save changes</button>
		{/snippet}
	</Modal>
	<CredentialsModal bind:open={credsOpen} account={creds} name={p.firstName} phone={p.whatsapp ?? p.phone} title="Patient portal created" />
{/if}
