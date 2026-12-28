<script lang="ts">
	import { page } from '$app/state';
	import OrderDetail from '#lib/components/domain/OrderDetail.svelte';
</script>

{#key page.params.id}
	<OrderDetail id={page.params.id ?? ''} portal="hospital" back="/hospital/labs" />
{/key}
