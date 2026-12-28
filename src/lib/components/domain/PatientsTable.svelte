<script lang="ts">
	import type { Snippet } from 'svelte';
	import { MessageCircle, Users } from '@lucide/svelte';
	import { age, date } from '#lib/utils/format.ts';
	import { SOURCES } from '#convex/lib/constants.ts';
	import Avatar from '../ui/Avatar.svelte';
	import Badge from '../ui/Badge.svelte';
	import SearchInput from '../ui/SearchInput.svelte';
	import Loading from '../ui/Loading.svelte';
	import EmptyState from '../ui/EmptyState.svelte';

	type Row = { _id: string; name: string; patientNo: string; gender: string; dob: string; phone: string; whatsapp?: string; email?: string; source: string; clinicName: string | null; orderCount: number; lastVisit: number; hasPortal: boolean };
	let { rows, loading = false, base, search = $bindable(''), showClinic = true, children }: { rows: Row[]; loading?: boolean; base: string; search?: string; showClinic?: boolean; children?: Snippet } = $props();
	const tone: Record<string, string> = { partner: 'sky', manual_referral: 'violet', walk_in: 'amber', hospital: 'emerald' };
	const short: Record<string, string> = { partner: 'Partner', manual_referral: 'Manual referral', walk_in: 'Walk-in', hospital: 'Hospital' };
</script>

<div class="card">
	<div class="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
		<SearchInput bind:value={search} placeholder="Search name, ID, phone or email…" class="sm:w-80" />
		<div class="flex gap-2 sm:ml-auto">{@render children?.()}</div>
	</div>
	{#if loading}
		<Loading rows={6} />
	{:else if rows.length === 0}
		<EmptyState title="No patients found" body="Register a patient or adjust your search." icon={Users} />
	{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th>Patient</th><th>Gender / Age</th><th>Contact</th><th>Source</th>{#if showClinic}<th>Clinic / facility</th>{/if}<th class="text-right">Requests</th><th>Last visit</th></tr></thead>
				<tbody>
					{#each rows as p (p._id)}
						<tr>
							<td>
								<a href="{base}/{p._id}" class="flex items-center gap-3">
									<Avatar name={p.name} size="sm" />
									<span><span class="block font-semibold whitespace-nowrap text-slate-800">{p.name}</span><span class="mono text-[11px] whitespace-nowrap text-slate-400">{p.patientNo}</span></span>
								</a>
							</td>
							<td class="text-slate-600">{p.gender} · {age(p.dob)}</td>
							<td class="text-slate-600"><span class="flex items-center gap-1.5">{p.phone}{#if p.whatsapp}<MessageCircle size={13} class="text-emerald-500" />{/if}</span><span class="block text-[11px] text-slate-400">{p.email ?? ''}</span></td>
							<td><Badge tone={tone[p.source]}>{short[p.source] ?? SOURCES[p.source as keyof typeof SOURCES]}</Badge></td>
							{#if showClinic}<td class="text-slate-600">{p.clinicName ?? '—'}</td>{/if}
							<td class="text-right font-semibold">{p.orderCount}</td>
							<td class="text-slate-500">{date(p.lastVisit)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
