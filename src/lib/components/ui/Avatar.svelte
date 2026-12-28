<script lang="ts">
	import { avatarColor, initials } from '#lib/utils/format.ts';
	let { name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' | 'xl' } = $props();
	const sizes = { sm: 'size-8 text-[11px]', md: 'size-10 text-xs', lg: 'size-12 text-sm', xl: 'size-16 text-lg' };
</script>

<span class="grid shrink-0 place-items-center rounded-full font-bold text-white {sizes[size]} {avatarColor(name)}">{initials(name)}</span>
