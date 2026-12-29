<script lang="ts">
	/**
	 * The ⓘ knowledge icon: a short guide to what a figure, field or button means.
	 * Opens on hover, keyboard focus or tap; Escape closes it. The bubble is positioned
	 * against the viewport so it is never clipped by a card or table.
	 */
	import { fade } from 'svelte/transition';
	import { Info } from '@lucide/svelte';

	let { text, label = 'What does this mean?', size = 14, class: cls = '' }: { text: string; label?: string; size?: number; class?: string } = $props();

	const id = `tip-${Math.random().toString(36).slice(2, 10)}`;
	let btn: HTMLButtonElement | undefined = $state();
	let open = $state(false);
	let pos = $state({ x: 0, y: 0, below: false });

	function show() {
		if (!btn) return;
		const r = btn.getBoundingClientRect();
		const below = r.top < 110;
		pos = { x: Math.min(Math.max(r.left + r.width / 2, 150), window.innerWidth - 150), y: below ? r.bottom + 8 : r.top - 8, below };
		open = true;
	}
	const hide = () => (open = false);
</script>

<svelte:window onscroll={hide} onresize={hide} />

<button
	bind:this={btn}
	type="button"
	class="tip-btn {cls}"
	aria-label={label}
	aria-describedby={open ? id : undefined}
	aria-expanded={open}
	onmouseenter={show}
	onmouseleave={hide}
	onfocus={show}
	onblur={hide}
	onclick={(e) => (e.preventDefault(), e.stopPropagation(), open ? hide() : show())}
	onkeydown={(e) => e.key === 'Escape' && hide()}
>
	<Info {size} />
</button>
{#if open}
	<span role="tooltip" {id} class={['tip-pop', pos.below && 'tip-below']} style:left="{pos.x}px" style:top="{pos.y}px" transition:fade={{ duration: 120 }}>{text}</span>
{/if}
