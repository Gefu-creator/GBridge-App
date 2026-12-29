<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { page } from '$app/state';
	import {
		BadgeCheck,
		Building,
		CreditCard,
		FlaskConical,
		Handshake,
		House,
		LogIn,
		Mail,
		MapPin,
		Menu,
		Phone,
		ShieldCheck,
		Sparkles,
		TestTubes,
		UserRound,
		X
	} from '@lucide/svelte';
	import Logo from '../layout/Logo.svelte';
	import ThemeToggle from '../ui/ThemeToggle.svelte';
	import { session } from '#lib/stores/session.svelte.ts';

	let { children, transparent = false }: { children: Snippet; transparent?: boolean } = $props();
	let open = $state(false);
	let scrolled = $state(false);
	// The sign-in state lives in localStorage, so it is only known in the browser. Waiting for mount keeps the server HTML and hydration identical.
	let mounted = $state(false);
	const checkScroll = () => (scrolled = window.scrollY > 24);
	onMount(() => {
		mounted = true;
		// The page can open already scrolled (a /#how link, a refresh mid-page, Back): set the header to match.
		checkScroll();
		requestAnimationFrame(checkScroll);
	});
	const signedIn = $derived(mounted && !!session.token);

	const links = [
		{ label: 'Home', href: '/', icon: House },
		{ label: 'Services', href: '/#services', icon: Sparkles },
		{ label: 'How referrals work', href: '/#how', icon: Handshake },
		{ label: 'Test catalog & prices', href: '/tests', icon: TestTubes },
		{ label: 'For partner clinics', href: '/#clinics', icon: Building },
		{ label: 'For patients', href: '/#patients', icon: UserRound },
		{ label: 'Verify a report', href: '/verify', icon: BadgeCheck },
		{ label: 'Pay an invoice', href: '/verify#pay', icon: CreditCard },
		{ label: 'Become a partner', href: '/partner', icon: Handshake },
		{ label: 'Contact us', href: '/#contact', icon: Phone }
	];
	const solid = $derived(!transparent || scrolled);
	$effect(() => {
		page.url.href;
		open = false;
	});
</script>

<svelte:window onscroll={checkScroll} onhashchange={checkScroll} />

<a href="#main" class="sr-only z-[70] rounded-full bg-white px-4 py-2 font-semibold text-navy-900 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>

<header class="fixed inset-x-0 top-0 z-40 transition-all duration-300 {solid ? 'border-b border-slate-200/70 bg-white/85 shadow-sm backdrop-blur-xl' : 'bg-transparent'}">
	<div class="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3.5 sm:px-6">
		<button class="grid size-11 place-items-center rounded-2xl transition {solid ? 'bg-navy-900 text-white hover:bg-navy-800' : 'bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20'}" onclick={() => (open = true)} aria-label="Open navigation menu">
			<Menu size={20} />
		</button>
		<Logo dark={!solid} />
		<nav class="ml-6 hidden items-center gap-1 text-sm font-semibold whitespace-nowrap xl:flex">
			{#each links.slice(1, 5) as l (l.href)}
				<a href={l.href} class="rounded-full px-3.5 py-2 transition {solid ? 'text-slate-600 hover:bg-slate-100 hover:text-navy-900' : 'text-white/80 hover:bg-white/10 hover:text-white'}">{l.label}</a>
			{/each}
		</nav>
		<div class="ml-auto flex items-center gap-2">
			<ThemeToggle class={solid ? 'border-slate-200 text-slate-600 hover:border-brand-300 hover:text-brand-600' : 'border-white/20 bg-white/10 text-white hover:bg-white/20'} />
			<a href="/verify" class="hidden rounded-full px-4 py-2 text-sm font-semibold sm:block {solid ? 'text-slate-700 hover:bg-slate-100' : 'text-white hover:bg-white/10'}">Verify report</a>
			<a href={signedIn ? '/login?resume=1' : '/login'} class="btn btn-primary"><LogIn size={16} /> {signedIn ? 'Dashboard' : 'Sign in'}</a>
		</div>
	</div>
</header>

{#if open}
	<div class="fixed inset-0 z-50">
		<button class="absolute inset-0 bg-navy-950/60 backdrop-blur-sm" aria-label="Close menu" onclick={() => (open = false)} transition:fade={{ duration: 180 }}></button>
		<aside class="gradient-navy absolute inset-y-0 left-0 flex w-[320px] max-w-[88vw] flex-col shadow-2xl" transition:fly={{ x: -340, duration: 260 }}>
			<div class="flex items-center justify-between p-5">
				<Logo dark />
				<button class="grid size-10 place-items-center rounded-xl text-white/70 hover:bg-white/10" onclick={() => (open = false)} aria-label="Close menu"><X size={20} /></button>
			</div>
			<div class="mx-5 h-px bg-white/10"></div>
			<nav class="flex-1 space-y-1 overflow-y-auto p-4">
				{#each links as l (l.href)}
					{const Icon = $derived(l.icon)}
					<a href={l.href} class="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition {page.url.pathname === l.href ? 'bg-brand-500 text-white' : 'text-white/80 hover:bg-white/10 hover:text-white'}">
						<Icon size={18} /> {l.label}
					</a>
				{/each}
			</nav>
			<div class="space-y-2 p-4">
				<a href="/login" class="btn btn-primary w-full"><LogIn size={16} /> Sign in to dashboard</a>
				<a href="/partner" class="btn w-full border border-white/20 text-white hover:bg-white/10"><Handshake size={16} /> Apply as partner clinic</a>
				<p class="pt-2 text-center text-[11px] text-white/40">MLSCN-licensed · NDPA-compliant data handling</p>
			</div>
		</aside>
	</div>
{/if}

<main id="main" class="min-h-screen bg-white">
	{@render children()}
</main>

<footer id="contact" class="gradient-navy text-white">
	<div class="mx-auto grid max-w-7xl gap-10 px-6 py-16 md:grid-cols-4">
		<div class="md:col-span-2">
			<Logo dark />
			<p class="mt-4 max-w-md text-sm text-white/60">GBridge Diagnostic Centers connects clinics, patients and certified laboratory professionals on one secure platform — from referral to verified result.</p>
			<div class="mt-6 flex flex-wrap gap-2 text-xs">
				<span class="rounded-full bg-white/10 px-3 py-1.5"><ShieldCheck size={12} class="mr-1 inline" />MLSCN licensed</span>
				<span class="rounded-full bg-white/10 px-3 py-1.5"><FlaskConical size={12} class="mr-1 inline" />ISO 15189 aligned QC</span>
				<span class="rounded-full bg-white/10 px-3 py-1.5"><BadgeCheck size={12} class="mr-1 inline" />NDPA 2023</span>
			</div>
		</div>
		<div>
			<p class="mb-4 text-sm font-bold">Platform</p>
			<ul class="space-y-2 text-sm text-white/60">
				<li><a class="hover:text-white" href="/tests">Test catalog</a></li>
				<li><a class="hover:text-white" href="/partner">Partner program</a></li>
				<li><a class="hover:text-white" href="/verify">Verify a report</a></li>
				<li><a class="hover:text-white" href="/login">Sign in</a></li>
			</ul>
		</div>
		<div>
			<p class="mb-4 text-sm font-bold">Contact</p>
			<ul class="space-y-3 text-sm text-white/60">
				<li class="flex gap-2"><MapPin size={16} class="shrink-0" /> 12 Admiralty Way, Lekki Phase 1, Lagos</li>
				<li class="flex gap-2"><Phone size={16} /> +234 800 000 0000</li>
				<li class="flex gap-2"><Mail size={16} /> results@gbridgelab.com</li>
			</ul>
		</div>
	</div>
	<div class="border-t border-white/10 py-5 text-center text-xs text-white/40">© {new Date().getFullYear()} GBridge Diagnostic Centers Ltd. All rights reserved.</div>
</footer>
