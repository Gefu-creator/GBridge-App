<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { CalendarDays, ChevronLeft, ChevronRight, Clock, Plus, X } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { time } from '#lib/utils/format.ts';
	import { HOSPITAL_DEPARTMENTS, SHIFT_STATUS, SHIFT_TYPES, label, tone } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	const me = $derived(viewer());
	const canAssign = $derived(['super_admin', 'hospital_admin', 'nurse'].includes(me.role));
	const isAdmin = $derived(['super_admin', 'hospital_admin'].includes(me.role));
	const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	const monday = (d: Date) => {
		const x = new Date(d);
		x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
		x.setHours(0, 0, 0, 0);
		return x;
	};
	let start = $state(monday(new Date()));
	const days = $derived(Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return d; }));
	const from = $derived(iso(days[0]));
	const to = $derived(iso(days[6]));
	const today = iso(new Date());
	const q = useQuery(api.hospital.ops.roster, () => withToken({ from, to }));
	const staff = useQuery(api.hospital.common.staff, () => withToken({}));
	let dept = $state('');
	const shifts = $derived((q.data ?? []).filter((s) => !dept || s.department === dept));
	const people = $derived([...new Map(shifts.map((s) => [s.staffId, { id: s.staffId, name: s.staffName, role: s.staffRole }])).values()].sort((a, b) => a.name.localeCompare(b.name)));
	const cell = (id: string, date: string) => shifts.find((s) => s.staffId === id && s.date === date);
	const mine = $derived((q.data ?? []).filter((s) => s.staffId === me._id && s.date === today));
	const move = (n: number) => { const d = new Date(start); d.setDate(d.getDate() + n * 7); start = d; };
	const shiftStyle: Record<string, string> = { morning: 'bg-amber-50 text-amber-800 border-amber-200', afternoon: 'bg-sky-50 text-sky-800 border-sky-200', night: 'bg-indigo-50 text-indigo-800 border-indigo-200', on_call: 'bg-violet-50 text-violet-800 border-violet-200' };

	let open = $state(false);
	let form = $state({ staffId: '', shift: 'morning' as keyof typeof SHIFT_TYPES, department: HOSPITAL_DEPARTMENTS[0], note: '', dates: [] as string[] });
	let busy = $state(false);
	async function assign(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			const n = await client.mutation(api.hospital.ops.assignShift, { token: tok(), staffId: form.staffId as Id<'users'>, dates: form.dates, shift: form.shift, department: form.department, note: form.note || undefined });
			toast.success(`Roster updated (${n} new shift${n === 1 ? '' : 's'})`);
			open = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	const clock = (id: Id<'shifts'>, action: 'in' | 'out' | 'absent') => client.mutation(api.hospital.ops.clock, { token: tok(), id, action }).then(() => toast.success(action === 'in' ? 'Clocked in' : action === 'out' ? 'Clocked out' : 'Marked absent')).catch((e) => toast.error(e));
	const remove = (id: Id<'shifts'>) => client.mutation(api.hospital.ops.removeShift, { token: tok(), id }).then(() => toast.success('Shift removed')).catch((e) => toast.error(e));
</script>

<svelte:head><title>e-Shift roster · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="e-Shift" title="Duty roster" subtitle="Weekly shifts for doctors, nurses, pharmacists and records staff, with clock-in and clock-out.">
	{#snippet actions()}{#if canAssign}<button class="btn btn-primary" onclick={() => { form = { staffId: '', shift: 'morning', department: HOSPITAL_DEPARTMENTS[0], note: '', dates: [] }; open = true; }}><Plus size={16} /> Assign shift</button>{/if}{/snippet}
</PageHeader>

{#if mine.length}
	<div class="mb-6 flex flex-wrap items-center gap-4 rounded-3xl gradient-brand p-5 text-white shadow-glow">
		<Clock size={22} />
		{#each mine as s (s._id)}
			<div class="flex-1"><p class="font-bold">Your shift today: {SHIFT_TYPES[s.shift].label} · {SHIFT_TYPES[s.shift].hours}</p><p class="text-sm text-white/80">{s.department} · {label(SHIFT_STATUS, s.status)}{s.checkInAt ? ` since ${time(s.checkInAt)}` : ''}</p></div>
			{#if s.status === 'scheduled'}<button class="btn bg-white text-brand-700" onclick={() => clock(s._id, 'in')}>Clock in</button>{/if}
			{#if s.status === 'checked_in'}<button class="btn bg-white text-brand-700" onclick={() => clock(s._id, 'out')}>Clock out</button>{/if}
		{/each}
	</div>
{/if}

<div class="card">
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
		<div class="flex items-center gap-2">
			<button class="btn btn-ghost p-2" aria-label="Previous week" onclick={() => move(-1)}><ChevronLeft size={18} /></button>
			<p class="section-title flex items-center gap-2"><CalendarDays size={18} class="text-brand-600" /> {days[0].toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })} – {days[6].toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
			<button class="btn btn-ghost p-2" aria-label="Next week" onclick={() => move(1)}><ChevronRight size={18} /></button>
			<button class="btn btn-ghost btn-sm" onclick={() => (start = monday(new Date()))}>This week</button>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			{#each Object.entries(SHIFT_TYPES) as [k, s] (k)}<span class={['rounded-lg border px-2 py-0.5 text-[11px] font-semibold', shiftStyle[k]]}>{s.label} {s.hours}</span>{/each}
			<select class="input select w-52" bind:value={dept}><option value="">All departments</option>{#each HOSPITAL_DEPARTMENTS as d (d)}<option>{d}</option>{/each}</select>
		</div>
	</div>
	{#if q.isLoading}<Loading rows={6} />{:else if !people.length}<p class="p-8 text-center text-sm text-slate-500">No shifts this week{dept ? ` in ${dept}` : ''}.</p>{:else}
		<div class="overflow-x-auto">
			<table class="table">
				<thead><tr><th class="min-w-48">Staff</th>{#each days as d (d.getTime())}<th class={['min-w-32 text-center', iso(d) === today && 'text-brand-600']}>{d.toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric' })}</th>{/each}</tr></thead>
				<tbody>
					{#each people as p (p.id)}
						<tr>
							<td><p class="font-semibold">{p.name}</p><p class="text-[11px] text-slate-500">{p.role}</p></td>
							{#each days as d (d.getTime())}
								{const s = $derived(cell(p.id, iso(d)))}
								<td class="text-center">
									{#if s}
										<div class={['group relative rounded-xl border px-2 py-1.5 text-xs', shiftStyle[s.shift]]}>
											<p class="font-bold">{SHIFT_TYPES[s.shift].label}</p>
											<p class="truncate text-[10px] opacity-80">{s.department}</p>
											{#if s.status !== 'scheduled'}<Badge tone={tone(SHIFT_STATUS, s.status)}>{label(SHIFT_STATUS, s.status)}</Badge>{/if}
											{#if isAdmin && s.status === 'scheduled'}
												<div class="mt-1 hidden justify-center gap-1 group-hover:flex">
													{#if iso(d) <= today}<button class="text-[10px] font-semibold text-rose-600" onclick={() => clock(s._id, 'absent')}>Absent</button>{/if}
													<button class="text-slate-500" aria-label="Remove shift" onclick={() => remove(s._id)}><X size={12} /></button>
												</div>
											{/if}
										</div>
									{:else}<span class="text-slate-200">—</span>{/if}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<Modal bind:open title="Assign shift" size="md">
	<form id="shift" class="space-y-4" onsubmit={assign}>
		<Field label="Staff member" required><select class="input select" bind:value={form.staffId} required><option value="">Select…</option>{#each staff.data ?? [] as s (s._id)}<option value={s._id}>{s.name} · {s.roleLabel}</option>{/each}</select></Field>
		<div class="grid gap-4 sm:grid-cols-2">
			<Field label="Shift" required><select class="input select" bind:value={form.shift}>{#each Object.entries(SHIFT_TYPES) as [k, s] (k)}<option value={k}>{s.label} ({s.hours})</option>{/each}</select></Field>
			<Field label="Department" required><select class="input select" bind:value={form.department}>{#each HOSPITAL_DEPARTMENTS as d (d)}<option>{d}</option>{/each}</select></Field>
		</div>
		<Field label="Days (this roster week)" required>
			<div class="flex flex-wrap gap-2">
				{#each days as d (d.getTime())}
					{const k = $derived(iso(d))}
					<button type="button" class={['chip', form.dates.includes(k) && 'chip-active']} onclick={() => (form.dates = form.dates.includes(k) ? form.dates.filter((x) => x !== k) : [...form.dates, k])}>{d.toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric' })}</button>
				{/each}
			</div>
		</Field>
		<Field label="Note"><input class="input" bind:value={form.note} /></Field>
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button><button class="btn btn-primary" form="shift" disabled={busy}>Save</button>{/snippet}
</Modal>
