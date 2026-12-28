<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import { Inbox } from '@lucide/svelte';
	let { title, body, icon: Icon = Inbox, children }: { title: string; body?: string; icon?: Component<any>; children?: Snippet } = $props();
</script>

<div class="flex flex-col items-center justify-center px-6 py-14 text-center">
	<span class="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-50 to-violet-50 text-brand-500 ring-1 ring-brand-100"><Icon size={24} /></span>
	<p class="mt-4 font-bold text-slate-800">{title}</p>
	{#if body}<p class="mt-1 max-w-sm text-sm text-slate-500">{body}</p>{/if}
	{#if children}<div class="mt-5">{@render children()}</div>{/if}
</div>
