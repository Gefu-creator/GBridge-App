<script lang="ts">
	import { Activity, Droplets, HeartPulse, Thermometer, Wind } from '@lucide/svelte';
	let { vitals }: { vitals?: { bp?: string; pulse?: string; temp?: string; respRate?: string; spo2?: string; weight?: string; glucose?: string } | null } = $props();
	const hot = $derived(Number(vitals?.temp) >= 37.8);
	const lowSat = $derived(!!vitals?.spo2 && Number(vitals.spo2) < 94);
</script>

{#if vitals}
	<div class="flex flex-wrap gap-2 text-xs">
		{#if vitals.bp}<span class="chip"><Activity size={13} /> BP {vitals.bp}</span>{/if}
		{#if vitals.pulse}<span class="chip"><HeartPulse size={13} /> {vitals.pulse} bpm</span>{/if}
		{#if vitals.temp}<span class={['chip', hot && 'bg-rose-50 text-rose-700']}><Thermometer size={13} /> {vitals.temp}°C</span>{/if}
		{#if vitals.respRate}<span class="chip"><Wind size={13} /> RR {vitals.respRate}</span>{/if}
		{#if vitals.spo2}<span class={['chip', lowSat && 'bg-rose-50 text-rose-700']}><Droplets size={13} /> SpO₂ {vitals.spo2}%</span>{/if}
		{#if vitals.weight}<span class="chip">{vitals.weight} kg</span>{/if}
		{#if vitals.glucose}<span class="chip">RBS {vitals.glucose}</span>{/if}
	</div>
{:else}
	<p class="text-xs text-slate-400">No vitals recorded yet.</p>
{/if}
