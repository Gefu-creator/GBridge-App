<script lang="ts">
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import DiscountManager from '#lib/components/domain/DiscountManager.svelte';
</script>

<svelte:head><title>Partner discounts · GBridge Clinic</title></svelte:head>

<PageHeader eyebrow="Partnership" title="Your partner discounts" subtitle="Rates negotiated with GBridge. They are applied automatically to every request you submit." />
<DiscountManager editable={false} />
