<script lang="ts" module>
	export type Vitals = { bp: string; pulse: string; temp: string; respRate: string; spo2: string; weight: string; height: string; glucose: string };
	export const blankVitals = (): Vitals => ({ bp: '', pulse: '', temp: '', respRate: '', spo2: '', weight: '', height: '', glucose: '' });
	/** Drop empty readings so optional validators accept them. */
	export const cleanVitals = (v: Vitals) => Object.fromEntries(Object.entries(v).filter(([, x]) => x)) as Partial<Vitals>;
</script>

<script lang="ts">
	let { value = $bindable() }: { value: Vitals } = $props();
	const fields: [keyof Vitals, string, string][] = [
		['bp', 'Blood pressure', 'mmHg e.g. 120/80'],
		['pulse', 'Pulse', 'bpm'],
		['temp', 'Temperature', '°C'],
		['respRate', 'Resp. rate', '/min'],
		['spo2', 'SpO₂', '%'],
		['weight', 'Weight', 'kg'],
		['height', 'Height', 'cm'],
		['glucose', 'Blood glucose', 'mmol/L']
	];
	const bmi = $derived.by(() => {
		const w = Number(value.weight), h = Number(value.height) / 100;
		return w && h ? (w / (h * h)).toFixed(1) : '';
	});
</script>

<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
	{#each fields as [k, label, hint] (k)}
		<label class="block">
			<span class="label">{label}</span>
			<input class="input" bind:value={value[k]} placeholder={hint} inputmode={k === 'bp' ? 'text' : 'decimal'} />
		</label>
	{/each}
</div>
{#if bmi}<p class="mt-2 text-xs text-slate-500">BMI <b class="text-slate-800">{bmi}</b> kg/m²</p>{/if}
