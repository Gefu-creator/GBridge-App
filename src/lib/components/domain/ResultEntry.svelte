<script lang="ts">
	import { untrack } from 'svelte';
	import { useConvexClient } from 'convex-svelte';
	import { CircleCheck, Save } from '@lucide/svelte';
	import { api, type Doc, type Id } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { flagValue, refRangeText } from '#convex/lib/pricing.ts';
	import { dateTime } from '#lib/utils/format.ts';

	let { orderId, test, existing, readonly = false }: { orderId: string; test: Doc<'tests'>; existing?: Doc<'results'>; readonly?: boolean } = $props();
	const client = useConvexClient();

	let values = $state<Record<string, string>>(untrack(() => Object.fromEntries((existing?.values ?? []).map((v) => [v.name, v.value]))));
	let narrative = $state(untrack(() => existing?.narrative ?? ''));
	let comment = $state(untrack(() => existing?.comment ?? ''));
	let busy = $state(false);
	let dirty = $state(false);

	const flagTone: Record<string, string> = { H: 'bg-rose-100 text-rose-700', L: 'bg-amber-100 text-amber-700', A: 'bg-rose-100 text-rose-700', N: 'bg-emerald-50 text-emerald-600' };

	async function save() {
		busy = true;
		try {
			await client.mutation(api.orders.saveResult, {
				token: tok(),
				orderId: orderId as Id<'orders'>,
				testId: test._id,
				values: test.parameters.map((p) => ({
					name: p.name,
					value: String(values[p.name] ?? '').trim(),
					unit: p.unit || undefined,
					ref: refRangeText(p) || undefined,
					flag: flagValue(p, String(values[p.name] ?? ''))
				})),
				narrative: narrative || undefined,
				comment: comment || undefined
			});
			dirty = false;
			toast.success(`${test.name} saved`);
		} catch (e) {
			toast.error(e);
		} finally {
			busy = false;
		}
	}
</script>

<div class="rounded-2xl border border-slate-200">
	<div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
		<div>
			<p class="font-bold text-slate-800">{test.name} <span class="text-xs font-medium text-slate-400">· {test.code}</span></p>
			<p class="text-[11px] text-slate-500">{test.department} · {test.sampleType}</p>
		</div>
		{#if existing}<span class="flex items-center gap-1 text-[11px] font-semibold text-emerald-600"><CircleCheck size={14} /> Entered by {existing.enteredBy} · {dateTime(existing.enteredAt)}</span>{/if}
	</div>
	<div class="p-4">
		{#if test.parameters.length}
			<div class="overflow-x-auto">
				<table class="w-full text-sm">
					<thead><tr class="text-left text-[11px] text-slate-400"><th class="pb-2 font-semibold">Parameter</th><th class="pb-2 font-semibold">Result</th><th class="pb-2 font-semibold">Unit</th><th class="pb-2 font-semibold">Reference</th><th class="pb-2 font-semibold">Flag</th></tr></thead>
					<tbody>
						{#each test.parameters as p (p.name)}
							{const flag = $derived(flagValue(p, String(values[p.name] ?? '')))}
							<tr class="border-t border-slate-100">
								<td class="py-2 pr-3 font-medium text-slate-700">{p.name}</td>
								<td class="py-2 pr-3">
									{#if readonly}
										<span class="font-semibold">{values[p.name] ?? '—'}</span>
									{:else if p.kind === 'option'}
										<select class="input py-1.5" bind:value={values[p.name]} onchange={() => (dirty = true)}><option value="">—</option>{#each p.options ?? [] as o (o)}<option>{o}</option>{/each}</select>
									{:else}
										<input class="input py-1.5 {p.kind === 'numeric' ? 'w-32' : ''}" type={p.kind === 'numeric' ? 'number' : 'text'} step="any" bind:value={values[p.name]} oninput={() => (dirty = true)} />
									{/if}
								</td>
								<td class="py-2 pr-3 text-xs text-slate-500">{p.unit ?? ''}</td>
								<td class="py-2 pr-3 text-xs text-slate-500">{refRangeText(p)}</td>
								<td class="py-2">{#if flag}<span class="rounded-md px-2 py-0.5 text-[11px] font-bold {flagTone[flag]}">{flag === 'N' ? 'Normal' : flag === 'H' ? 'High' : flag === 'L' ? 'Low' : 'Abnormal'}</span>{/if}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
		{#if test.reportStyle === 'narrative' || narrative}
			<label class="mt-3 block"><span class="label">Findings & impression</span><textarea class="input min-h-32" bind:value={narrative} readonly={readonly} oninput={() => (dirty = true)} placeholder="Describe findings and conclude with IMPRESSION…"></textarea></label>
		{/if}
		<label class="mt-3 block"><span class="label">Scientist's comment</span><input class="input" bind:value={comment} readonly={readonly} oninput={() => (dirty = true)} placeholder="Optional" /></label>
		{#if !readonly}
			<div class="mt-3 flex justify-end"><button class="btn {dirty || !existing ? 'btn-solid' : 'btn-outline'} btn-sm" onclick={save} disabled={busy}><Save size={14} /> {existing ? 'Update result' : 'Save result'}</button></div>
		{/if}
	</div>
</div>
