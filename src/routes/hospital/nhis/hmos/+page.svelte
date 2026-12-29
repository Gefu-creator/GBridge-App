<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { Building2, Pencil, Plus } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { naira } from '#lib/utils/format.ts';
	import { INSURER_TYPES, NHIS_SCHEMES } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const canEdit = $derived(['super_admin', 'hospital_admin', 'nhis_officer'].includes(viewer().role));
	const q = useQuery(api.hospital.nhis.hmos, () => withToken());
	type Hmo = NonNullable<typeof q.data>[number];
	type Plan = Hmo['plans'][number];
	let busy = $state(false);

	const blankHmo = () => ({ id: '', code: '', name: '', type: INSURER_TYPES[2], nhiaRegNo: '', email: '', phone: '', address: '', contactPerson: '', claimsEmail: '', paymentTermsDays: 30, active: true });
	let h = $state(blankHmo());
	let hOpen = $state(false);
	function editHmo(x: Hmo) {
		h = { id: x._id, code: x.code, name: x.name, type: x.type, nhiaRegNo: x.nhiaRegNo ?? '', email: x.email ?? '', phone: x.phone ?? '', address: x.address ?? '', contactPerson: x.contactPerson ?? '', claimsEmail: x.claimsEmail ?? '', paymentTermsDays: x.paymentTermsDays, active: x.active };
		hOpen = true;
	}
	const opt = (s: string) => s.trim() || undefined;
	async function saveHmo(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await client.mutation(api.hospital.nhis.saveHmo, { token: tok(), id: (h.id || undefined) as Id<'hmos'> | undefined, code: h.code, name: h.name, type: h.type, nhiaRegNo: opt(h.nhiaRegNo), email: opt(h.email), phone: opt(h.phone), address: opt(h.address), contactPerson: opt(h.contactPerson), claimsEmail: opt(h.claimsEmail), paymentTermsDays: Number(h.paymentTermsDays), active: h.active });
			toast.success('Insurer saved');
			hOpen = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}

	const COVER = ['consultation', 'drugs', 'labs', 'imaging', 'inpatient', 'procedure', 'maternity'] as const;
	const blankPlan = (hmoId = '') => ({ id: '', hmoId, name: '', scheme: NHIS_SCHEMES[0], capitationRate: 750, drugCopayPercent: 10, consultationCopayPercent: 0, coverage: { consultation: true, drugs: true, labs: true, imaging: false, inpatient: true, procedure: false, maternity: true }, annualLimit: '' as number | '', paRequiredAbove: 20000, active: true });
	let p = $state(blankPlan());
	let pOpen = $state(false);
	function editPlan(x: Plan) {
		p = { id: x._id, hmoId: x.hmoId, name: x.name, scheme: x.scheme, capitationRate: x.capitationRate, drugCopayPercent: x.drugCopayPercent, consultationCopayPercent: x.consultationCopayPercent, coverage: { ...x.coverage }, annualLimit: x.annualLimit ?? '', paRequiredAbove: x.paRequiredAbove, active: x.active };
		pOpen = true;
	}
	async function savePlan(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await client.mutation(api.hospital.nhis.savePlan, { token: tok(), id: (p.id || undefined) as Id<'insurancePlans'> | undefined, hmoId: p.hmoId as Id<'hmos'>, name: p.name, scheme: p.scheme, capitationRate: Number(p.capitationRate), drugCopayPercent: Number(p.drugCopayPercent), consultationCopayPercent: Number(p.consultationCopayPercent), coverage: p.coverage, annualLimit: p.annualLimit === '' ? undefined : Number(p.annualLimit), paRequiredAbove: Number(p.paRequiredAbove), active: p.active });
			toast.success('Plan saved');
			pOpen = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Insurers & plans · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="NHIS & Insurance" title="Insurers & plans" subtitle="NHIA, state health insurance agencies and private HMOs the hospital is accredited with, and what each plan covers.">
	{#snippet actions()}{#if canEdit}<button class="btn btn-primary" onclick={() => { h = blankHmo(); hOpen = true; }}><Plus size={16} /> Add insurer</button>{/if}{/snippet}
</PageHeader>

{#if q.isLoading}<Loading rows={5} />{:else}
	<div class="space-y-5">
		{#each q.data ?? [] as x (x._id)}
			<section class={['card card-pad', !x.active && 'opacity-60']}>
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div class="flex items-center gap-3">
						<span class="grid size-11 place-items-center rounded-2xl bg-brand-50 text-brand-600"><Building2 size={20} /></span>
						<div>
							<p class="font-bold">{x.name} <span class="mono text-xs text-slate-400">{x.code}</span></p>
							<p class="text-xs text-slate-500">{x.type}{x.nhiaRegNo ? ` · NHIA reg ${x.nhiaRegNo}` : ''} · pays in {x.paymentTermsDays} days{x.claimsEmail ? ` · claims to ${x.claimsEmail}` : ''}</p>
						</div>
					</div>
					<div class="flex flex-wrap items-center gap-2">
						<span class="chip">{x.enrolees} active enrolees</span>
						<span class="chip">Owes {naira(x.receivable, 0)}</span>
						{#if canEdit}<button class="btn btn-ghost p-2" aria-label="Edit insurer" onclick={() => editHmo(x)}><Pencil size={15} /></button>{/if}
					</div>
				</div>
				<div class="mt-4 overflow-x-auto">
					<table class="table">
						<thead><tr><th>Plan</th><th>Covers</th><th class="text-right">Capitation</th><th class="text-right">Co-pay</th><th class="text-right">PA above</th><th class="text-right">Annual limit</th>{#if canEdit}<th></th>{/if}</tr></thead>
						<tbody>
							{#each x.plans as pl (pl._id)}
								<tr class={[!pl.active && 'opacity-50']}>
									<td><p class="font-semibold">{pl.name}</p><p class="text-[11px] text-slate-500">{pl.scheme}</p></td>
									<td class="max-w-72"><div class="flex flex-wrap gap-1">{#each COVER as k (k)}{#if pl.coverage[k]}<Badge tone="emerald">{k}</Badge>{/if}{/each}</div></td>
									<td class="text-right">{naira(pl.capitationRate, 0)}/mo</td>
									<td class="text-right text-sm">Drugs {pl.drugCopayPercent}%<br />Consult {pl.consultationCopayPercent}%</td>
									<td class="text-right">{naira(pl.paRequiredAbove, 0)}</td>
									<td class="text-right">{pl.annualLimit ? naira(pl.annualLimit, 0) : 'None'}</td>
									{#if canEdit}<td class="text-right"><button class="btn btn-ghost p-2" aria-label="Edit plan" onclick={() => editPlan(pl)}><Pencil size={14} /></button></td>{/if}
								</tr>
							{:else}<tr><td colspan="7" class="text-sm text-slate-500">No plans yet.</td></tr>{/each}
						</tbody>
					</table>
				</div>
				{#if canEdit}<button class="btn btn-ghost btn-sm mt-2" onclick={() => { p = blankPlan(x._id); pOpen = true; }}><Plus size={14} /> Add plan</button>{/if}
			</section>
		{/each}
	</div>
{/if}

<Modal bind:open={hOpen} title={h.id ? 'Edit insurer' : 'Add insurer'} size="lg">
	<form id="hmo" class="grid gap-4 sm:grid-cols-2" onsubmit={saveHmo}>
		<Field label="Code" required><input class="input uppercase" bind:value={h.code} required /></Field>
		<Field label="Type" required><select class="input select" bind:value={h.type}>{#each INSURER_TYPES as t (t)}<option>{t}</option>{/each}</select></Field>
		<Field label="Name" required class="sm:col-span-2"><input class="input" bind:value={h.name} required /></Field>
		<Field label="NHIA registration no."><input class="input" bind:value={h.nhiaRegNo} /></Field>
		<Field label="Payment terms (days)" required><input class="input" type="number" min="0" bind:value={h.paymentTermsDays} /></Field>
		<Field label="Contact person"><input class="input" bind:value={h.contactPerson} /></Field>
		<Field label="Phone"><input class="input" bind:value={h.phone} /></Field>
		<Field label="Email"><input class="input" type="email" bind:value={h.email} /></Field>
		<Field label="Claims email"><input class="input" type="email" bind:value={h.claimsEmail} /></Field>
		<Field label="Address" class="sm:col-span-2"><input class="input" bind:value={h.address} /></Field>
		<label class="flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={h.active} /> Accredited / active</label>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (hOpen = false)}>Cancel</button><button class="btn btn-primary" form="hmo" disabled={busy}>Save insurer</button>{/snippet}
</Modal>

<Modal bind:open={pOpen} title={p.id ? 'Edit plan' : 'Add plan'} size="lg">
	<form id="plan" class="grid gap-4 sm:grid-cols-2" onsubmit={savePlan}>
		<Field label="Plan name" required><input class="input" bind:value={p.name} required /></Field>
		<Field label="Scheme" required><select class="input select" bind:value={p.scheme}>{#each NHIS_SCHEMES as s (s)}<option>{s}</option>{/each}</select></Field>
		<Field label="Capitation per enrolee per month (₦)" required><input class="input" type="number" min="0" bind:value={p.capitationRate} /></Field>
		<Field label="PA required above (₦)" required><input class="input" type="number" min="0" bind:value={p.paRequiredAbove} /></Field>
		<Field label="Drug co-pay (%)" required><input class="input" type="number" min="0" max="100" bind:value={p.drugCopayPercent} /></Field>
		<Field label="Consultation co-pay (%)" required><input class="input" type="number" min="0" max="100" bind:value={p.consultationCopayPercent} /></Field>
		<Field label="Annual limit (₦)" hint="Leave blank for no limit."><input class="input" type="number" min="0" bind:value={p.annualLimit} /></Field>
		<label class="flex items-center gap-2 self-end pb-3 text-sm"><input type="checkbox" bind:checked={p.active} /> Active</label>
		<Field label="Covered services" class="sm:col-span-2">
			<div class="flex flex-wrap gap-2">{#each COVER as k (k)}<label class={['chip relative cursor-pointer capitalize', p.coverage[k] && 'chip-active']}><input type="checkbox" class="sr-only" bind:checked={p.coverage[k]} /> {k}</label>{/each}</div>
		</Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (pOpen = false)}>Cancel</button><button class="btn btn-primary" form="plan" disabled={busy}>Save plan</button>{/snippet}
</Modal>
