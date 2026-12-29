<script lang="ts">
	import EmojiText from '#lib/components/ui/EmojiText.svelte';
	import Glyph from '#lib/components/ui/Glyph.svelte';
	import type { Snippet } from 'svelte';
	import { slide, fade, fly } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { useQuery, useConvexClient } from 'convex-svelte';
	import {
		Bell,
		ChevronDown,
		ChevronsLeft,
		ChevronsRight,
		KeyRound,
		LogOut,
		Menu,
		UserRound,
		X
	} from '@lucide/svelte';
	import { api } from '#lib/convex.ts';
	import { session, withToken } from '#lib/stores/session.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import { provideViewer } from '#lib/viewer.svelte.ts';
	import { homeFor, type NavItem } from '#lib/nav.ts';
	import { NAV_EMOJI } from '#lib/emoji.ts';
	import { splitEmoji } from '#lib/glyphs.ts';
	import { ROLES, type Role } from '#convex/lib/constants.ts';
	import { ago } from '#lib/utils/format.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { deviceAlerts } from '#lib/push.svelte.ts';
	import { onMount } from 'svelte';
	import Logo from './Logo.svelte';
	import ThemeToggle from '../ui/ThemeToggle.svelte';
	import Avatar from '../ui/Avatar.svelte';
	import Loading from '../ui/Loading.svelte';

	let {
		nav,
		allowed,
		portal,
		children
	}: { nav: NavItem[]; allowed: Role[]; portal: 'lab' | 'admin' | 'clinic' | 'patient' | 'hospital'; children: Snippet } = $props();

	const client = useConvexClient();
	const me = useQuery(api.auth.me, () => ({ token: session.token ?? undefined }));
	const notes = useQuery(api.notifications.mine, () => ({ token: session.token ?? undefined, limit: 12 }));
	provideViewer(() => me.data);

	const viewer = $derived(me.data);
	const ok = $derived(!!viewer && allowed.includes(viewer.role as Role) && !viewer.mustChangePassword && !viewer.twoFactorSetupRequired);
	// Counts wait until the account is allowed in, so a blocked one asks for nothing.
	const labCounts = useQuery(api.orders.counts, () => (ok && (portal === 'lab' || portal === 'clinic') ? withToken() : 'skip'));
	const hospCounts = useQuery(api.hospital.common.counts, () => (ok && portal === 'hospital' ? withToken() : 'skip'));
	const appts = useQuery(api.appointments.pending, () => (ok && (portal === 'lab' || portal === 'patient') ? withToken() : 'skip'));
	const counts = $derived({
		data: {
			...((portal === 'hospital' ? hospCounts.data : labCounts.data) as Record<string, number> | undefined),
			appointments: appts.data ?? 0
		} as Record<string, number>
	});

	$effect(() => {
		if (!session.token) {
			goto(`/login?next=${encodeURIComponent(page.url.pathname)}`, { replaceState: true });
			return;
		}
		if (me.data === null) {
			session.clear();
			goto('/login', { replaceState: true });
		} else if (me.data) {
			if (me.data.mustChangePassword) goto('/change-password', { replaceState: true });
			else if (me.data.twoFactorSetupRequired) goto('/setup-2fa', { replaceState: true });
			else if (!allowed.includes(me.data.role as Role)) goto(homeFor(me.data.role), { replaceState: true });
		}
	});

	const path = $derived(page.url.pathname);
	const isActive = (href: string) => (href.split('/').length <= 2 ? path === href : path === href || path.startsWith(href + '/'));
	const visible = (roles?: Role[]) => !roles || (viewer && roles.includes(viewer.role as Role));

	let open = $state<Record<string, boolean>>({});
	$effect(() => {
		for (const item of nav)
			if (item.children?.some((c) => isActive(c.href))) open[item.label] = true;
	});

	const title: string = $derived.by(() => {
		for (const item of nav) {
			for (const c of item.children ?? []) if (isActive(c.href)) return item.label;
			if (item.href && isActive(item.href)) return item.label;
		}
		return nav[0].label;
	});

	let userMenu = $state(false);
	let bellMenu = $state(false);

	onMount(() => void deviceAlerts.init());

	// New notifications arrive over the live Convex subscription: announce each one once,
	// as a toast when the tab is visible and as a device alert when it is in the background.
	let seen: Set<string> | undefined;
	$effect(() => {
		const items = notes.data?.items;
		if (!items) return;
		if (!seen) {
			seen = new Set(items.map((n) => n._id));
			return;
		}
		for (const n of items) {
			if (seen.has(n._id)) continue;
			seen.add(n._id);
			if (n.read) continue;
			if (document.hidden) void deviceAlerts.show(n.title, n.body, n.link);
			else toast.info(splitEmoji(n.title).text, { body: n.body, action: n.link ? { label: 'Open', run: () => openNote(n._id, n.link) } : undefined });
		}
	});

	async function toggleAlerts() {
		if (!session.token) return;
		if (deviceAlerts.enabled) {
			await deviceAlerts.disable(client, session.token);
			toast.info('Device alerts are off for this browser');
		} else if (await deviceAlerts.enable(client, session.token)) {
			toast.success('Device alerts are on', deviceAlerts.pushing ? 'You will be alerted even when GBridge is closed.' : 'You will be alerted while GBridge is open in another tab.');
		} else if (deviceAlerts.permission === 'denied') {
			toast.warning('Notifications are blocked', 'Allow notifications for this site in your browser settings, then try again.');
		}
	}

	async function logout() {
		const t = session.token;
		await deviceAlerts.disable(client, t, true);
		session.clear();
		if (t) await client.mutation(api.auth.logout, { token: t }).catch(() => {});
		goto('/login');
	}

	async function openNote(id: string, link?: string) {
		bellMenu = false;
		if (session.token) await client.mutation(api.notifications.markRead, { token: session.token, id: id as any });
		if (link) goto(link);
	}

	const orgLine = $derived(
		viewer?.clinic?.name ??
			(viewer?.patient ? `Patient · ${viewer.patient.patientNo}` : portal === 'hospital' ? 'GBridge General Hospital' : 'GBridge Diagnostic Centers')
	);

	$effect(() => {
		path;
		ui.mobileNav = false;
	});
</script>

{#snippet sidebar(mobile: boolean)}
	{const compact = $derived(ui.collapsed && !mobile)}
	<div class="flex items-center justify-between gap-2 px-4 pt-5 pb-4">
		<Logo dark compact={compact} />
		{#if mobile}
			<button class="rounded-full p-2 text-white/70 hover:bg-white/10" onclick={() => (ui.mobileNav = false)} aria-label="Close menu"><X size={18} /></button>
		{/if}
	</div>
	<div class="mx-4 mb-3 h-px bg-white/10"></div>
	{#if portal !== 'patient' && !compact}
		<div class="mx-4 mb-3 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-[11px] font-semibold tracking-wide text-sky-200 uppercase">
			{portal === 'lab' ? 'Laboratory Workspace' : portal === 'admin' ? 'Enterprise Admin Console' : portal === 'hospital' ? 'General Hospital Workspace' : 'Partner Clinic Portal'}
		</div>
	{/if}
	<nav class="nav-scroll flex-1 space-y-1 overflow-y-auto px-3 pb-4" aria-label="Main">
		{#each nav.filter((n) => visible(n.roles)) as item (item.label)}
			{const Icon = $derived(item.icon)}
			{const badge = $derived(item.badge ? counts.data?.[item.badge] : undefined)}
			{#if item.children}
				{const activeGroup = $derived(item.children.some((c) => isActive(c.href)))}
				<button
					class="nav-link flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition {activeGroup ? 'nav-active' : 'text-white/80 hover:bg-white/10 hover:text-white'}"
					onclick={() => (compact ? goto(item.children![0].href) : (open[item.label] = !open[item.label]))}
					title={item.label}
				>
					{#if NAV_EMOJI[item.label]}<Glyph emoji={NAV_EMOJI[item.label]} size="nav" />{:else}<Icon size={18} class="shrink-0" />{/if}
					{#if !compact}
						<span class="flex-1 text-left">{item.label}</span>
						{#if badge}<span class="rounded-full bg-coral-500 px-1.5 text-[10px] font-bold text-white">{badge}</span>{/if}
						<ChevronDown size={16} class="transition {open[item.label] ? 'rotate-180' : ''}" />
					{/if}
				</button>
				{#if open[item.label] && !compact}
					<div class="mt-1 mb-2 space-y-1 rounded-2xl bg-white/[0.07] p-1.5" transition:slide={{ duration: 160 }}>
						{#each item.children.filter((c) => visible(c.roles)) as c (c.href)}
							<a
								href={c.href}
								aria-current={isActive(c.href) ? 'page' : undefined}
								class="block rounded-xl px-4 py-2 pl-9 text-[13px] font-medium transition {isActive(c.href) ? 'bg-white/90 text-navy-900 shadow' : 'text-white/75 hover:bg-white/10 hover:text-white'}"
							>{c.label}</a>
						{/each}
					</div>
				{/if}
			{:else}
				<a
					href={item.href}
					title={item.label}
					aria-current={isActive(item.href!) ? 'page' : undefined}
					class="nav-link flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition {isActive(item.href!) ? 'nav-active' : 'text-white/80 hover:bg-white/10 hover:text-white'}"
				>
					{#if NAV_EMOJI[item.label]}<Glyph emoji={NAV_EMOJI[item.label]} size="nav" />{:else}<Icon size={18} class="shrink-0" />{/if}
					{#if !compact}
						<span class="flex-1">{item.label}</span>
						{#if badge}<span class="rounded-full bg-coral-500 px-1.5 text-[10px] font-bold text-white">{badge}</span>{/if}
						{#if item.href?.endsWith('/notifications') && notes.data?.unread}<span class="rounded-full bg-coral-500 px-1.5 text-[10px] font-bold text-white">{notes.data.unread}</span>{/if}
					{/if}
				</a>
			{/if}
		{/each}
	</nav>
	<div class="space-y-1 border-t border-white/10 px-3 py-3">
		<a href="/{portal === 'admin' ? 'lab' : portal}/account" class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/80 hover:bg-white/10" title="My account">
			<UserRound size={18} />{#if !compact}My Account{/if}
		</a>
		<button class="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/80 hover:bg-white/10" onclick={logout} title="Logout">
			<LogOut size={18} />{#if !compact}Logout{/if}
		</button>
	</div>
{/snippet}

{#if !ok}
	<div class="grid min-h-screen place-items-center bg-slate-50"><Loading label="Securing your session…" /></div>
{:else}
	<a href="#app-content" class="sr-only z-[70] rounded-full bg-white px-4 py-2 font-semibold text-slate-900 shadow-lg focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
	<div class="bg-app flex min-h-screen gap-3 p-0 lg:p-3">
		<!-- Desktop sidebar -->
		<aside class="gradient-navy sticky top-3 hidden h-[calc(100vh-1.5rem)] shrink-0 flex-col rounded-3xl shadow-xl transition-all duration-300 lg:flex {ui.collapsed ? 'w-[84px]' : 'w-[260px]'}">
			<button
				class="absolute top-6 -right-3 z-10 grid size-6 place-items-center rounded-full border border-slate-200 bg-white text-slate-500 shadow hover:text-brand-600"
				onclick={() => ui.toggleCollapsed()}
				aria-label="Toggle sidebar"
			>
				{#if ui.collapsed}<ChevronsRight size={14} />{:else}<ChevronsLeft size={14} />{/if}
			</button>
			{@render sidebar(false)}
		</aside>

		<!-- Mobile drawer -->
		{#if ui.mobileNav}
			<div class="fixed inset-0 z-40 lg:hidden">
				<button class="absolute inset-0 bg-navy-950/60" aria-label="Close menu" onclick={() => (ui.mobileNav = false)} transition:fade={{ duration: 150 }}></button>
				<aside class="gradient-navy relative flex h-full w-[280px] flex-col shadow-2xl" transition:fly={{ x: -280, duration: 220 }}>
					{@render sidebar(true)}
				</aside>
			</div>
		{/if}

		<main class="bg-panel flex min-w-0 flex-1 flex-col lg:rounded-3xl lg:shadow-sm">
			<header class="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-100 bg-white/85 px-4 py-3.5 backdrop-blur sm:px-6 lg:rounded-t-3xl">
				<button class="rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onclick={() => (ui.mobileNav = true)} aria-label="Open menu"><Menu size={20} /></button>
				<h2 class="flex min-w-0 items-center gap-2 truncate text-lg font-extrabold text-slate-900">{#if NAV_EMOJI[title]}<Glyph emoji={NAV_EMOJI[title]} size="sm" />{/if}<span class="truncate">{title}</span></h2>
				<div class="ml-auto flex items-center gap-3">
					<ThemeToggle class="border-slate-200 text-slate-600 hover:border-brand-300 hover:text-brand-600" />
					<div class="relative">
						<button class="relative grid size-10 place-items-center rounded-full border border-slate-200 text-slate-600 hover:border-brand-300 hover:text-brand-600" onclick={() => ((bellMenu = !bellMenu), (userMenu = false))} aria-label="Notifications">
							<Bell size={18} />
							{#if notes.data?.unread}<span class="absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full bg-coral-500 px-1 text-[9px] font-bold text-white ring-2 ring-white">{notes.data.unread}</span>{/if}
						</button>
						{#if bellMenu}
							<div class="absolute right-0 mt-2 w-[min(360px,90vw)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl" transition:fly={{ y: -6, duration: 140 }}>
								<div class="flex items-center justify-between border-b border-slate-100 px-4 py-3">
									<p class="text-sm font-bold">Notifications</p>
									<button class="text-xs font-semibold text-brand-600" onclick={() => session.token && client.mutation(api.notifications.markRead, { token: session.token })}>Mark all read</button>
								</div>
								{#if deviceAlerts.supported}
									<button class="flex w-full items-center justify-between gap-3 border-b border-slate-100 bg-emerald-50/50 px-4 py-2.5 text-left text-xs hover:bg-emerald-50" onclick={toggleAlerts} disabled={deviceAlerts.busy} aria-pressed={deviceAlerts.enabled}>
										<span><span class="flex items-center gap-1.5 font-semibold text-slate-700"><Glyph emoji="📲" bare /> Device alerts</span><span class="block text-[11px] text-slate-500">{deviceAlerts.enabled ? 'On for this browser' : 'Get a pop-up when something needs you'}</span></span>
										<span class="relative h-5 w-9 shrink-0 rounded-full transition {deviceAlerts.enabled ? 'bg-emerald-500' : 'bg-slate-300'}"><span class="absolute top-0.5 size-4 rounded-full bg-white shadow transition-all {deviceAlerts.enabled ? 'left-[18px]' : 'left-0.5'}"></span></span>
									</button>
								{/if}
								<div class="max-h-96 overflow-y-auto">
									{#each notes.data?.items ?? [] as n (n._id)}
										<button class="flex w-full gap-3 border-b border-slate-50 px-4 py-3 text-left hover:bg-slate-50" onclick={() => openNote(n._id, n.link)}>
											<span class="mt-1.5 size-2 shrink-0 rounded-full {n.read ? 'bg-slate-200' : 'bg-coral-500'}"></span>
											<span class="min-w-0">
												<span class="block text-sm font-semibold text-slate-800"><EmojiText text={n.title} /></span>
												<span class="block text-xs text-slate-500">{n.body}</span>
												<span class="mt-0.5 block text-[10px] text-slate-400">{ago(n._creationTime)}</span>
											</span>
										</button>
									{:else}
										<p class="px-4 py-10 text-center text-sm text-slate-400">You're all caught up.</p>
									{/each}
								</div>
								<a href="/{portal === 'admin' ? 'lab' : portal}/notifications" class="block bg-slate-50 py-2.5 text-center text-xs font-semibold text-brand-600" onclick={() => (bellMenu = false)}>View all</a>
							</div>
						{/if}
					</div>
					<div class="relative">
						<button class="flex items-center gap-3 rounded-full py-1 pr-1 pl-3 hover:bg-slate-50" onclick={() => ((userMenu = !userMenu), (bellMenu = false))}>
							<span class="hidden text-right sm:block">
								<span class="block text-[13px] leading-tight font-bold text-slate-800 uppercase">{viewer?.name}</span>
								<span class="block text-[11px] leading-tight text-slate-500 uppercase">{orgLine}</span>
							</span>
							<Avatar name={viewer?.name ?? ''} size="sm" />
						</button>
						{#if userMenu}
							<div class="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl" transition:fly={{ y: -6, duration: 140 }}>
								<div class="px-3 py-2.5">
									<p class="text-sm font-bold">{viewer?.name}</p>
									<p class="text-xs text-slate-500">{ROLES[viewer?.role as Role]}</p>
								</div>
								<a class="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-slate-50" href="/{portal === 'admin' ? 'lab' : portal}/account" onclick={() => (userMenu = false)}><UserRound size={16} /> My account</a>
								<a class="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-slate-50" href="/{portal === 'admin' ? 'lab' : portal}/account#password" onclick={() => (userMenu = false)}><KeyRound size={16} /> Change password</a>
								<button class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-rose-600 hover:bg-rose-50" onclick={logout}><LogOut size={16} /> Sign out</button>
							</div>
						{/if}
					</div>
				</div>
			</header>
			<div id="app-content" tabindex="-1" class="flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8">
				{#key path}
					<div class="animate-fade-up">{@render children()}</div>
				{/key}
			</div>
		</main>
	</div>
{/if}

<svelte:window onclick={(e) => { const t = e.target as HTMLElement; if (!t.closest('.relative')) { userMenu = false; bellMenu = false; } }} />
