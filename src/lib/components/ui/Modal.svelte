<script lang="ts">
	import type { Snippet } from 'svelte';
	import { X } from '@lucide/svelte';
	import { fade, scale } from 'svelte/transition';

	let {
		open = $bindable(false),
		title,
		subtitle,
		size = 'md',
		children,
		footer,
		onclose
	}: {
		open?: boolean;
		title: string;
		subtitle?: string;
		size?: 'sm' | 'md' | 'lg' | 'xl';
		children: Snippet;
		footer?: Snippet;
		onclose?: () => void;
	} = $props();

	const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };
	/** Render at <body> so transformed/filtered ancestors can't trap position:fixed. */
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}
	function close() {
		open = false;
		onclose?.();
	}
</script>

<svelte:window onkeydown={(e) => open && e.key === 'Escape' && close()} />

{#if open}
	<div use:portal class="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
		<button class="absolute inset-0 bg-navy-950/50 backdrop-blur-sm" aria-label="Close" onclick={close} transition:fade={{ duration: 150 }}></button>
		<div class="relative flex max-h-[92vh] w-full {widths[size]} flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl" transition:scale={{ start: 0.96, duration: 180 }}>
			<header class="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
				<div>
					<h2 class="text-lg font-bold text-slate-900">{title}</h2>
					{#if subtitle}<p class="mt-0.5 text-sm text-slate-500">{subtitle}</p>{/if}
				</div>
				<button class="btn btn-ghost -mr-2 -mt-1 p-2" onclick={close} aria-label="Close dialog"><X size={18} /></button>
			</header>
			<div class="overflow-y-auto px-6 py-5">{@render children()}</div>
			{#if footer}
				<footer class="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-4">{@render footer()}</footer>
			{/if}
		</div>
	</div>
{/if}
