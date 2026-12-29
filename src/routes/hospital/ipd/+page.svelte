<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { goto } from '$app/navigation';
	import { BedDouble, Sparkles, UserPlus, Wrench } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { ago, naira } from '#lib/utils/format.ts';
	import { BED_STATUS, PAYERS, label } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatCard from '#lib/components/ui/StatCard.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import PatientPicker, { type PickedPatient } from '#lib/components/domain/PatientPicker.svelte';
	import AdmitModal from '#lib/components/hospital/AdmitModal.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const isClinical = $derived(['super_admin', 'hospital_admin', 'doctor', 'nurse'].includes(viewer().role));
	const q = useQuery(api.hospital.ipd.board, () => withToken());
	const wards = $derived(q.data ?? []);
	const beds = $derived(wards.flatMap((w) => w.beds));
	const n = (s: string) => beds.filter((b) => b.status === s).length;
	const style: Record<string, string> = {
		available: 'border-emerald-200 bg-emerald-50/60 hover:border-emerald-400',
		occupied: 'border-brand-200 bg-brand-50 hover:border-brand-400',
		cleaning: 'border-amber-200 bg-amber-50/70',
		maintenance: 'border-slate-200 bg-slate-100'
	};

	let pickOpen = $state(false);
	let patient = $state<PickedPatient | null>(null);
	let admitOpen = $state(false);
	function startAdmit() {
		if (!patient) return toast.error('Select the patient to admit.');
		pickOpen = false;
		admitOpen = true;
	}
	const setStatus = (id: Id<'beds'>, status: 'available' | 'cleaning' | 'maintenance') =>
		client.mutation(api.hospital.ipd.setBedStatus, { token: tok(), id, status }).then(() => toast.success(`Bed marked ${status}`)).catch((e) => toast.error(e));
</script>

<svelte:head><title>Bed board · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="In-patients" title="Bed board" subtitle="Every ward and bed at a glance. Click an occupied bed to open the admission.">
	{#snippet actions()}
		<a class="btn btn-outline" href="/hospital/ipd/admissions">Admissions list</a>
		{#if isClinical}<button class="btn btn-primary" onclick={() => (pickOpen = true)}><UserPlus size={16} /> Admit patient</button>{/if}
	{/snippet}
</PageHeader>

<div class="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
	<StatCard label="Occupied" value={`${n('occupied')} / ${beds.length}`} icon={BedDouble} tone="brand" />
	<StatCard label="Available" value={n('available')} icon={Sparkles} tone="emerald" />
	<StatCard label="Being cleaned" value={n('cleaning')} icon={Sparkles} tone="amber" />
	<StatCard label="Under maintenance" value={n('maintenance')} icon={Wrench} tone="violet" />
</div>

{#if q.isLoading}<Loading rows={6} />{:else}
	<div class="space-y-6">
		{#each wards.filter((w) => w.active) as w (w._id)}
			{const occ = $derived(w.beds.filter((b) => b.status === 'occupied').length)}
			<section class="card card-pad">
				<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
					<div><p class="section-title">{w.name}</p><p class="text-xs text-slate-500">{w.type} · {w.floor ?? ''} · {naira(w.dailyRate, 0)}/day{w.nurseInCharge ? ` · ${w.nurseInCharge}` : ''}</p></div>
					<span class="chip">{occ}/{w.beds.length} occupied</span>
				</div>
				<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
					{#each w.beds as b (b._id)}
						<div class={['rounded-2xl border p-3 transition', style[b.status]]}>
							<div class="flex items-center justify-between"><span class="text-sm font-bold">{b.label}</span><span class="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">{label(BED_STATUS, b.status)}</span></div>
							{#if b.admission}
								<button class="mt-2 block w-full text-left" onclick={() => goto(`/hospital/ipd/${b.admission!._id}`)}>
									<p class="truncate text-sm font-semibold text-slate-900">{b.admission.patientName}</p>
									<p class="text-[11px] text-slate-500">{b.admission.patientNo} · {PAYERS[b.admission.payer].split(' ')[0]}</p>
									<p class="text-[11px] text-slate-500">Admitted {ago(b.admission.admittedAt)}</p>
								</button>
							{:else if isClinical}
								<div class="mt-2 flex flex-wrap gap-1">
									{#if b.status !== 'available'}<button class="text-[11px] font-semibold text-emerald-700" onclick={() => setStatus(b._id, 'available')}>Mark ready</button>{/if}
									{#if b.status === 'available'}<button class="text-[11px] font-semibold text-slate-500" onclick={() => setStatus(b._id, 'maintenance')}>Out of service</button>{/if}
								</div>
							{/if}
						</div>
					{/each}
				</div>
			</section>
		{/each}
	</div>
{/if}

<Modal bind:open={pickOpen} title="Admit patient" subtitle="Choose the patient first, then the bed." size="md">
	<Field label="Patient" required><PatientPicker bind:value={patient} /></Field>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (pickOpen = false)}>Cancel</button><button class="btn btn-primary" onclick={startAdmit}>Continue</button>{/snippet}
</Modal>
{#if admitOpen && patient}<AdmitModal bind:open={admitOpen} patientId={patient._id} patientName={patient.name} />{/if}
