<script lang="ts" module>
	export type PickedPatient = {
		_id: string; patientNo: string; name: string; gender: string; dob: string; phone: string; email?: string; whatsapp?: string; clinicId?: string; source: string;
	};
</script>

<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import { Search, UserPlus, X } from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { tok } from '#lib/stores/session.svelte.ts';
	import { age } from '#lib/utils/format.ts';
	import Avatar from '../ui/Avatar.svelte';

	let { value = $bindable(null), onnew }: { value?: PickedPatient | null; onnew?: () => void } = $props();
	let term = $state('');
	let focused = $state(false);
	const results = useQuery(api.patients.lookup, () => (term.trim().length >= 2 ? { token: tok(), term } : 'skip'));
</script>

{#if value}
	<div class="flex items-center gap-4 rounded-2xl border border-brand-200 bg-brand-50/50 p-4">
		<Avatar name={value.name} />
		<div class="min-w-0 flex-1">
			<p class="font-bold text-slate-900">{value.name}</p>
			<p class="text-xs text-slate-500">{value.patientNo} · {value.gender} · {age(value.dob)} · {value.phone}</p>
			{#if value.email}<p class="text-xs text-slate-500">{value.email}</p>{/if}
		</div>
		<button type="button" class="btn btn-ghost p-2" onclick={() => (value = null)} aria-label="Change patient"><X size={16} /></button>
	</div>
{:else}
	<div class="relative">
		<div class="flex gap-2">
			<label class="relative flex-1">
				<Search size={16} class="absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
				<input class="input pl-10" placeholder="Search patient by name, GBP number, phone or email" bind:value={term} onfocus={() => (focused = true)} onblur={() => setTimeout(() => (focused = false), 180)} />
			</label>
			{#if onnew}<button type="button" class="btn btn-outline" onclick={onnew}><UserPlus size={16} /> New patient</button>{/if}
		</div>
		{#if focused && term.trim().length >= 2}
			<div class="absolute z-30 mt-2 w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
				{#each results.data ?? [] as p (p._id)}
					<button type="button" class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50" onclick={() => ((value = p as PickedPatient), (term = ''))}>
						<Avatar name={p.name} size="sm" />
						<span class="min-w-0 flex-1"><span class="block text-sm font-semibold">{p.name}</span><span class="block text-xs text-slate-500">{p.patientNo} · {p.phone}</span></span>
						<span class="text-xs text-slate-400">{p.gender} · {age(p.dob)}</span>
					</button>
				{:else}
					<div class="px-4 py-6 text-center text-sm text-slate-500">
						{results.isLoading ? 'Searching…' : 'No patient found.'}
						{#if onnew && !results.isLoading}<button type="button" class="ml-1 font-semibold text-brand-600" onmousedown={onnew}>Register a new patient</button>{/if}
					</div>
				{/each}
			</div>
		{/if}
	</div>
{/if}
