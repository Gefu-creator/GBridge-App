<script lang="ts">
	import { untrack } from 'svelte';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { BadgePercent, Building, ClipboardList, Send, Stethoscope, UserRound } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { quote, type PricingRule } from '#convex/lib/pricing.ts';
	import { COUNCILS, PRACTITIONER_ROLES, PRIORITIES, PROVISIONAL_DIAGNOSES, SOURCES, SPECIALTIES } from '#convex/lib/constants.ts';
	import { blankPatient, compact } from '#lib/forms.ts';
	import { naira } from '#lib/utils/format.ts';
	import Field from '../ui/Field.svelte';
	import Modal from '../ui/Modal.svelte';
	import TestPicker from './TestPicker.svelte';
	import PatientPicker, { type PickedPatient } from './PatientPicker.svelte';
	import PatientFields from './PatientFields.svelte';
	import CredentialsModal from './CredentialsModal.svelte';

	let {
		mode,
		initialPatient = null,
		encounterId,
		defaultSource = 'walk_in',
		defaultDiagnosis = ''
	}: {
		mode: 'lab' | 'clinic';
		initialPatient?: PickedPatient | null;
		encounterId?: string;
		defaultSource?: 'partner' | 'manual_referral' | 'walk_in';
		defaultDiagnosis?: string;
	} = $props();

	const client = useConvexClient();
	const catalog = useQuery(api.catalog.list, {});
	const clinics = useQuery(api.clinics.options, () => (mode === 'lab' ? { token: tok() } : 'skip'));

	let patient = $state<PickedPatient | null>(untrack(() => initialPatient));
	let source = $state<'partner' | 'manual_referral' | 'walk_in'>(untrack(() => (mode === 'clinic' ? 'partner' : defaultSource)));
	let clinicId = $state('');
	let referringFacility = $state('');
	let practitionerId = $state('');
	let practitionerMode = $state<'saved' | 'new'>('saved');
	let practitioner = $state({ fullName: '', role: 'Medical Doctor', council: 'MDCN', licenseNo: '', phone: '', email: '', specialty: '' });
	let savePractitioner = $state(true);
	let priority = $state<'routine' | 'urgent' | 'stat'>('routine');
	let provisionalDiagnosis = $state(untrack(() => defaultDiagnosis));
	let clinicalNotes = $state('');
	let testIds = $state<string[]>([]);
	let autoConfirm = $state(true);
	let overrides = $state<Record<string, { type: 'percent' | 'amount'; value: number }>>({});
	let orderOverride = $state<{ type: 'percent' | 'amount'; value: number }>({ type: 'percent', value: 0 });
	let showAdjust = $state(false);
	let busy = $state(false);

	// Patient selection drives source/clinic defaults for the lab.
	$effect(() => {
		if (mode === 'lab' && patient) {
			source = patient.source as typeof source;
			clinicId = patient.clinicId ?? '';
		}
	});

	const effectiveClinic = $derived(mode === 'clinic' ? 'own' : source === 'partner' ? clinicId : '');
	const practitioners = useQuery(api.clinics.practitioners, () =>
		mode === 'clinic' ? { token: tok() } : effectiveClinic ? { token: tok(), clinicId: effectiveClinic as Id<'clinics'> } : 'skip'
	);
	const rules = useQuery(api.discounts.forClinic, () =>
		mode === 'clinic' ? { token: tok() } : effectiveClinic ? { token: tok(), clinicId: effectiveClinic as Id<'clinics'> } : 'skip'
	);
	$effect(() => {
		if (practitioners.data && practitioners.data.length === 0) practitionerMode = 'new';
	});

	const selectedTests = $derived((catalog.data ?? []).filter((t) => testIds.includes(t._id)));
	const q = $derived(
		quote(
			selectedTests.map((t) => ({ testId: t._id, code: t.code, name: t.name, category: t.category, price: t.price })),
			effectiveClinic ? ((rules.data ?? []) as unknown as PricingRule[]) : [],
			mode === 'lab' ? { items: overrides, order: orderOverride.value > 0 ? orderOverride : null } : {}
		)
	);
	const needsPractitioner = $derived(source !== 'walk_in');

	// New patient modal
	let newOpen = $state(false);
	let np = $state(blankPatient());
	let npPortal = $state(true);
	let creds = $state<{ email: string; password: string } | null>(null);
	let credsOpen = $state(false);

	async function createPatient(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			const res = await client.mutation(api.patients.create, {
				token: tok(),
				...compact(np),
				consentToMessaging: np.consentToMessaging,
				...(mode === 'lab'
					? {
							source,
							clinicId: source === 'partner' && clinicId ? (clinicId as Id<'clinics'>) : undefined,
							referringFacility: source === 'manual_referral' ? referringFacility : undefined
						}
					: {}),
				createPortalAccount: npPortal && !!np.email
			});
			patient = {
				_id: res.id,
				patientNo: res.patientNo,
				name: `${np.firstName} ${np.lastName}`,
				gender: np.gender,
				dob: np.dob,
				phone: np.phone,
				email: np.email,
				whatsapp: np.whatsapp,
				clinicId: mode === 'lab' && source === 'partner' ? clinicId : undefined,
				source
			};
			toast.success('Patient registered', res.patientNo);
			newOpen = false;
			if (res.account) {
				creds = res.account;
				credsOpen = true;
			}
			np = blankPatient();
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!patient) return toast.error(new Error('Select or register the patient first.'));
		if (!testIds.length) return toast.error(new Error('Select at least one test.'));
		busy = true;
		try {
			const usingSaved = practitionerMode === 'saved' && practitionerId;
			const res = await client.mutation(api.orders.create, {
				token: tok(),
				patientId: patient._id as Id<'patients'>,
				testIds: testIds as Id<'tests'>[],
				source: mode === 'lab' ? source : undefined,
				clinicId: mode === 'lab' && source === 'partner' && clinicId ? (clinicId as Id<'clinics'>) : undefined,
				referringFacility: source === 'manual_referral' ? referringFacility : undefined,
				practitionerId: needsPractitioner && usingSaved ? (practitionerId as Id<'practitioners'>) : undefined,
				practitioner: (needsPractitioner || practitioner.fullName) && !usingSaved && practitioner.fullName ? compact(practitioner) : undefined,
				savePractitioner: savePractitioner && source === 'partner',
				priority,
				provisionalDiagnosis: provisionalDiagnosis || undefined,
				clinicalNotes: clinicalNotes || undefined,
				itemOverrides:
					mode === 'lab'
						? Object.entries(overrides)
								.filter(([id, o]) => testIds.includes(id) && o.value > 0)
								.map(([testId, o]) => ({ testId: testId as Id<'tests'>, ...o }))
						: undefined,
				orderOverride: mode === 'lab' && orderOverride.value > 0 ? orderOverride : undefined,
				autoConfirm: mode === 'lab' ? autoConfirm : undefined,
				encounterId: encounterId as Id<'encounters'> | undefined
			});
			toast.success(mode === 'clinic' ? 'Request sent to GBridge' : 'Request created', res.orderNo);
			goto(mode === 'clinic' ? `/clinic/requests/${res.orderId}` : `/lab/orders/${res.orderId}`);
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<form class="grid gap-6 xl:grid-cols-[1fr_380px]" onsubmit={submit}>
	<div class="space-y-6">
		<!-- Patient -->
		<section class="card card-pad">
			<div class="mb-4 flex items-center gap-2"><UserRound size={18} class="text-brand-500" /><h3 class="section-title">Patient information</h3></div>
			{#if mode === 'lab'}
				<div class="mb-4 grid gap-2 sm:grid-cols-3">
					{#each Object.entries(SOURCES).filter(([k]) => k !== 'hospital') as [k, label] (k)}
						<button type="button" class="rounded-2xl border p-3 text-left text-sm transition {source === k ? 'border-brand-400 bg-brand-50 ring-4 ring-brand-100' : 'border-slate-200 hover:border-brand-200'}" onclick={() => (source = k as typeof source)}>
							<span class="block font-semibold text-slate-800">{label.split(' (')[0]}</span>
							<span class="text-xs text-slate-500">{k === 'partner' ? 'Discounts apply automatically' : k === 'manual_referral' ? 'Referred by a non-partner facility' : 'Self-referred / neutral patient'}</span>
						</button>
					{/each}
				</div>
				{#if source === 'partner'}
					<Field label="Referring partner clinic" required class="mb-4">
						<select class="input" bind:value={clinicId} required>
							<option value="" disabled>Select partner clinic</option>
							{#each clinics.data ?? [] as c (c._id)}<option value={c._id}>{c.name} · {c.code}</option>{/each}
						</select>
					</Field>
				{:else if source === 'manual_referral'}
					<Field label="Referring facility (non-partner)" required class="mb-4" hint="Name and location of the hospital/clinic on the referral note">
						<input class="input" bind:value={referringFacility} placeholder="e.g. St. Luke Hospital, Ibadan" required />
					</Field>
				{/if}
			{/if}
			<PatientPicker bind:value={patient} onnew={() => (newOpen = true)} />
		</section>

		<!-- Practitioner -->
		<section class="card card-pad">
			<div class="mb-4 flex items-center gap-2">
				<Stethoscope size={18} class="text-brand-500" />
				<h3 class="section-title">Requesting doctor / nurse in charge</h3>
				{#if !needsPractitioner}<span class="text-xs text-slate-400">(optional for walk-in)</span>{/if}
			</div>
			{#if (source === 'partner' || mode === 'clinic') && (practitioners.data?.length ?? 0) > 0}
				<div class="mb-4 inline-flex rounded-full bg-slate-100 p-1 text-xs font-semibold">
					<button type="button" class="rounded-full px-4 py-1.5 {practitionerMode === 'saved' ? 'bg-white shadow text-brand-700' : 'text-slate-500'}" onclick={() => (practitionerMode = 'saved')}>Select saved practitioner</button>
					<button type="button" class="rounded-full px-4 py-1.5 {practitionerMode === 'new' ? 'bg-white shadow text-brand-700' : 'text-slate-500'}" onclick={() => (practitionerMode = 'new')}>Enter new details</button>
				</div>
			{/if}
			{#if practitionerMode === 'saved' && (practitioners.data?.length ?? 0) > 0 && (source === 'partner' || mode === 'clinic')}
				<Field label="Practitioner" required={needsPractitioner}>
					<select class="input" bind:value={practitionerId} required={needsPractitioner}>
						<option value="" disabled>Select doctor or nurse</option>
						{#each practitioners.data ?? [] as p (p._id)}<option value={p._id}>{p.fullName} — {p.role} · {p.council} {p.licenseNo}</option>{/each}
					</select>
				</Field>
			{:else}
				<div class="grid gap-4 sm:grid-cols-3">
					<Field label="Full name" required={needsPractitioner}><input class="input" bind:value={practitioner.fullName} placeholder="Dr. / Nurse …" required={needsPractitioner} /></Field>
					<Field label="Designation" required={needsPractitioner}><select class="input" bind:value={practitioner.role}>{#each PRACTITIONER_ROLES as r (r)}<option>{r}</option>{/each}</select></Field>
					<Field label="Specialty"><select class="input" bind:value={practitioner.specialty}><option value="">—</option>{#each SPECIALTIES as s (s)}<option>{s}</option>{/each}</select></Field>
					<Field label="Regulatory council" required={needsPractitioner}><select class="input" bind:value={practitioner.council}>{#each Object.entries(COUNCILS) as [k, v] (k)}<option value={k}>{k} — {v}</option>{/each}</select></Field>
					<Field label="Licence / folio number" required={needsPractitioner}><input class="input" bind:value={practitioner.licenseNo} placeholder="e.g. MDCN/45213" required={needsPractitioner} /></Field>
					<Field label="Phone"><input class="input" type="tel" bind:value={practitioner.phone} /></Field>
				</div>
				{#if source === 'partner' || mode === 'clinic'}
					<label class="mt-3 flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" class="accent-brand-500" bind:checked={savePractitioner} /> Save this practitioner for future requests</label>
				{/if}
			{/if}
		</section>

		<!-- Clinical & tests -->
		<section class="card card-pad">
			<div class="mb-4 flex items-center gap-2"><ClipboardList size={18} class="text-brand-500" /><h3 class="section-title">Investigations requested</h3></div>
			<div class="grid gap-4 sm:grid-cols-2">
				<Field label="Priority" required>
					<div class="grid grid-cols-3 gap-2">
						{#each Object.entries(PRIORITIES) as [k, label] (k)}
							<button type="button" class="rounded-xl border px-2 py-2.5 text-xs font-semibold transition {priority === k ? (k === 'stat' ? 'border-rose-400 bg-rose-50 text-rose-700' : k === 'urgent' ? 'border-amber-400 bg-amber-50 text-amber-700' : 'border-brand-400 bg-brand-50 text-brand-700') : 'border-slate-200 text-slate-500'}" onclick={() => (priority = k as typeof priority)}>{label}</button>
						{/each}
					</div>
				</Field>
				<Field label="Provisional diagnosis">
					<input class="input" list="dx-list" bind:value={provisionalDiagnosis} placeholder="Select or type" />
					<datalist id="dx-list">{#each PROVISIONAL_DIAGNOSES as d (d)}<option value={d}></option>{/each}</datalist>
				</Field>
			</div>
			<div class="mt-4">
				<span class="label">Tests & investigations <span class="text-rose-500">*</span></span>
				<TestPicker tests={catalog.data ?? []} bind:selected={testIds} />
			</div>
			<Field label="Clinical notes / history" class="mt-4">
				<textarea class="input" rows="3" bind:value={clinicalNotes} placeholder="Relevant symptoms, medications, fasting status, LMP…"></textarea>
			</Field>
		</section>
	</div>

	<!-- Summary -->
	<aside class="space-y-4 xl:sticky xl:top-24 xl:self-start">
		<div class="card overflow-hidden">
			<div class="gradient-card p-5 text-white">
				<p class="text-xs font-semibold text-white/70">Estimated payable</p>
				<p class="mt-1 text-3xl font-extrabold">{naira(q.total)}</p>
				<div class="mt-4 grid grid-cols-2 gap-3 border-t border-white/20 pt-3 text-xs">
					<div><p class="text-white/70">Gross</p><p class="text-base font-bold">{naira(q.subtotal)}</p></div>
					<div><p class="text-white/70">Partner savings</p><p class="text-base font-bold">{naira(q.discountTotal)}</p></div>
				</div>
			</div>
			<div class="divide-y divide-slate-100">
				{#each q.items as i (i.testId)}
					<div class="px-5 py-3">
						<div class="flex items-start justify-between gap-3 text-sm">
							<span class="font-medium text-slate-700">{i.name}</span>
							<span class="text-right whitespace-nowrap">
								{#if i.discountAmount}<span class="block text-[11px] text-slate-400 line-through">{naira(i.price)}</span>{/if}
								<span class="font-bold">{naira(i.net)}</span>
							</span>
						</div>
						{#if i.discountAmount}<p class="mt-0.5 text-[11px] font-semibold text-emerald-600"><BadgePercent size={11} class="inline" /> {i.discountSource}: −{naira(i.discountAmount)}</p>{/if}
						{#if mode === 'lab' && showAdjust}
							<div class="mt-2 flex gap-2">
								<select class="input py-1.5 text-xs" value={overrides[i.testId]?.type ?? 'percent'} onchange={(e) => (overrides[i.testId] = { type: (e.currentTarget as HTMLSelectElement).value as 'percent' | 'amount', value: overrides[i.testId]?.value ?? 0 })}>
									<option value="percent">% off</option><option value="amount">₦ off</option>
								</select>
								<input class="input py-1.5 text-xs" type="number" min="0" step="any" placeholder="Override" value={overrides[i.testId]?.value || ''} oninput={(e) => (overrides[i.testId] = { type: overrides[i.testId]?.type ?? 'percent', value: Number((e.currentTarget as HTMLInputElement).value) })} />
							</div>
						{/if}
					</div>
				{:else}
					<p class="px-5 py-8 text-center text-sm text-slate-400">Selected tests will appear here with partner discounts applied.</p>
				{/each}
				{#if q.orderDiscountAmount}
					<div class="flex justify-between px-5 py-3 text-sm font-semibold text-emerald-600"><span>{q.orderDiscountSource}</span><span>−{naira(q.orderDiscountAmount)}</span></div>
				{/if}
			</div>
			{#if mode === 'lab'}
				<div class="border-t border-slate-100 p-4">
					<button type="button" class="text-xs font-semibold text-brand-600" onclick={() => (showAdjust = !showAdjust)}>{showAdjust ? 'Hide' : 'Apply'} GBridge discount adjustment</button>
					{#if showAdjust}
						<div class="mt-2 flex gap-2">
							<select class="input py-1.5 text-xs" bind:value={orderOverride.type}><option value="percent">% off total</option><option value="amount">₦ off total</option></select>
							<input class="input py-1.5 text-xs" type="number" min="0" step="any" placeholder="Combined tests" bind:value={orderOverride.value} />
						</div>
					{/if}
				</div>
			{/if}
		</div>
		{#if mode === 'clinic'}
			<p class="flex gap-2 rounded-2xl bg-emerald-50 p-4 text-xs text-emerald-800"><Building size={16} class="shrink-0" /> Your partner discounts are applied automatically. GBridge confirms the request and sends the invoice to the patient by email and WhatsApp.</p>
		{:else}
			<label class="flex items-center gap-2 rounded-2xl bg-slate-50 p-4 text-sm text-slate-700"><input type="checkbox" class="accent-brand-500" bind:checked={autoConfirm} /> Confirm now & issue invoice to patient</label>
		{/if}
		<button class="btn btn-primary w-full py-3.5 text-base" disabled={busy}><Send size={18} /> {busy ? 'Submitting…' : mode === 'clinic' ? 'Send request to GBridge' : 'Create test request'}</button>
	</aside>
</form>

<Modal bind:open={newOpen} title="Register new patient" subtitle={mode === 'clinic' ? 'The patient will be linked to your clinic and receive a unique GBridge ID.' : `Source: ${SOURCES[source]}`} size="lg">
	<form id="np-form" onsubmit={createPatient}>
		<PatientFields bind:value={np} />
		<label class="mt-4 flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" class="accent-brand-500" bind:checked={npPortal} /> Create patient portal login (requires email)</label>
	</form>
	{#snippet footer()}
		<button class="btn btn-outline" type="button" onclick={() => (newOpen = false)}>Cancel</button>
		<button class="btn btn-primary" form="np-form" disabled={busy}>Register patient</button>
	{/snippet}
</Modal>

<CredentialsModal bind:open={credsOpen} account={creds} name={patient?.name ?? ''} phone={patient?.whatsapp ?? patient?.phone} title="Patient portal created" />
