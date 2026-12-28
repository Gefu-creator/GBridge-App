<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { page } from '$app/state';
	import { BadgeCheck, ShieldX } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { dateTime } from '#lib/utils/format.ts';
	import type { ReportData } from '#lib/utils/pdf.ts';
	import PublicShell from '#lib/components/landing/PublicShell.svelte';
	import ReportView from '#lib/components/domain/ReportView.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';

	const code = $derived(page.params.code ?? '');
	const q = useQuery(api.reports.byCode, () => ({ code }));
</script>

<svelte:head><title>Report verification · GBridge Diagnostics</title></svelte:head>

<PublicShell>
	<section class="mx-auto max-w-5xl px-4 pt-28 pb-16 sm:px-6">
		{#if q.isLoading}
			<Loading label="Verifying report…" />
		{:else if !q.data}
			<div class="card card-pad mx-auto max-w-lg text-center">
				<ShieldX size={56} class="mx-auto text-rose-500" />
				<h1 class="mt-4 text-2xl font-extrabold">Report not found</h1>
				<p class="mt-2 text-slate-500">No certified report matches the code <span class="mono font-bold">{code}</span>. Check the code and try again, or contact GBridge.</p>
				<a href="/verify" class="btn btn-outline mt-6">Try another code</a>
			</div>
		{:else}
			<div class="no-print mb-6 flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 sm:flex-row sm:items-center">
				<BadgeCheck size={36} class="shrink-0 text-emerald-600" />
				<div>
					<p class="font-bold text-emerald-900">Authentic report — certified by {q.data.report.certifiedBy.name}, {q.data.report.certifiedBy.title}</p>
					<p class="text-sm text-emerald-800">Report {q.data.report.reportNo} · certified {dateTime(q.data.report.certifiedAt)} · licence {q.data.report.certifiedBy.licenseNo}</p>
				</div>
			</div>
			<ReportView data={q.data as unknown as ReportData} />
		{/if}
	</section>
</PublicShell>
