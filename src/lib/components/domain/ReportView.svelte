<script lang="ts">
	import { Download, ShieldCheck } from '@lucide/svelte';
	import { age, dateTime } from '#lib/utils/format.ts';
	import { reportPdf, type ReportData } from '#lib/utils/pdf.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';

	let { data }: { data: ReportData } = $props();
	let busy = $state(false);
	const flagTone: Record<string, string> = { H: 'text-rose-600', L: 'text-amber-600', A: 'text-rose-600' };

	async function download() {
		busy = true;
		try {
			await reportPdf(data);
		} catch (e) {
			toast.error(e, 'Could not build the PDF');
		} finally {
			busy = false;
		}
	}
</script>

<article class="theme-light overflow-hidden rounded-3xl border border-slate-200 bg-white text-slate-800 shadow-soft">
	<header class="gradient-navy flex flex-wrap items-start justify-between gap-4 p-6 text-white">
		<div>
			<p class="text-lg font-extrabold">{data.lab.name}</p>
			<p class="text-xs text-white/60">{data.lab.address} · {data.lab.phone}</p>
		</div>
		<div class="text-right">
			<p class="text-xs font-bold tracking-widest text-sky-200 uppercase">Certified laboratory report</p>
			<p class="font-mono text-sm">{data.report.reportNo}</p>
		</div>
	</header>
	<div class="grid gap-4 border-b border-slate-100 bg-slate-50/60 p-6 text-sm sm:grid-cols-4">
		{#each [['Patient', data.patient.name], ['Patient ID', data.patient.patientNo], ['Sex / Age', `${data.patient.gender} / ${age(data.patient.dob)}`], ['Request', data.order.orderNo], ['Referred by', data.clinic?.name ?? data.order.referringFacility ?? 'Walk-in'], ['Clinician', data.order.practitioner?.fullName ?? '—'], ['Sample collected', dateTime(data.order.sampleCollectedAt)], ['Reported', dateTime(data.report.certifiedAt)]] as [k, v] (k)}
			<div><p class="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">{k}</p><p class="font-semibold text-slate-800">{v}</p></div>
		{/each}
	</div>
	<div class="space-y-6 p-6">
		{#each data.order.items as item (item.testId)}
			{const res = $derived(data.results.find((r) => r.testId === item.testId))}
			<section>
				<h4 class="mb-2 rounded-lg bg-brand-50 px-3 py-2 text-sm font-bold text-navy-900">{item.name} <span class="font-normal text-slate-400">({item.code})</span></h4>
				{#if res}
					{#if res.values.length}
						<div class="overflow-x-auto">
							<table class="w-full text-sm">
								<thead><tr class="text-left text-[11px] text-slate-400"><th class="py-1.5 font-semibold">Parameter</th><th class="font-semibold">Result</th><th class="font-semibold">Unit</th><th class="font-semibold">Reference range</th></tr></thead>
								<tbody>
									{#each res.values as v (v.name)}
										<tr class="border-t border-slate-100">
											<td class="py-2 text-slate-600">{v.name}</td>
											<td class="font-bold {flagTone[v.flag ?? ''] ?? 'text-slate-900'}">{v.value || '—'} {#if v.flag && v.flag !== 'N'}<span class="text-[10px]">{v.flag}</span>{/if}</td>
											<td class="text-xs text-slate-500">{v.unit ?? ''}</td>
											<td class="text-xs text-slate-500">{v.ref ?? ''}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
					{#if res.narrative}<p class="mt-2 text-sm whitespace-pre-line text-slate-700">{res.narrative}</p>{/if}
					{#if res.comment}<p class="mt-2 text-xs text-slate-500 italic">Comment: {res.comment}</p>{/if}
				{:else}
					<p class="text-sm text-slate-400">Result pending.</p>
				{/if}
			</section>
		{/each}
		{#if data.report.summary}
			<div class="rounded-2xl bg-slate-50 p-4"><p class="text-xs font-bold text-slate-500 uppercase">Interpretation</p><p class="mt-1 text-sm text-slate-700">{data.report.summary}</p></div>
		{/if}
	</div>
	<footer class="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 p-6">
		<div class="flex items-center gap-3">
			<span class="grid size-11 place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/50"><ShieldCheck size={20} /></span>
			<div>
				<p class="text-sm font-bold text-slate-800">{data.report.certifiedBy.name}</p>
				<p class="text-xs text-slate-500">{data.report.certifiedBy.title} · {data.report.certifiedBy.council ?? 'Licence'} {data.report.certifiedBy.licenseNo}</p>
				<p class="text-[11px] text-slate-400">Verification code <span class="font-mono font-semibold text-slate-600">{data.report.verificationCode}</span></p>
			</div>
		</div>
		<button class="btn btn-primary no-print" onclick={download} disabled={busy}><Download size={16} /> {busy ? 'Preparing…' : 'Download PDF'}</button>
	</footer>
</article>
