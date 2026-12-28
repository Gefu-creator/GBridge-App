<script lang="ts">
	import Badge from './Badge.svelte';
	import { payLabel, payTone, statusLabel, statusTone } from '#lib/utils/format.ts';
	let { status, kind = 'order' }: { status: string; kind?: 'order' | 'payment' } = $props();
</script>

{#if kind === 'order'}
	<Badge tone={statusTone(status)}>{statusLabel(status)}</Badge>
{:else}
	<Badge tone={payTone(status)} dot>{payLabel(status)}</Badge>
{/if}
