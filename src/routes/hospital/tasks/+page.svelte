<script lang="ts">
	import { useConvexClient, useQuery } from 'convex-svelte';
	import { CheckSquare, Plus } from '@lucide/svelte';
	import { api, type Id } from '#lib/convex.ts';
	import { tok, withToken } from '#lib/stores/session.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { useViewer } from '#lib/viewer.svelte.ts';
	import { dateTime } from '#lib/utils/format.ts';
	import { HOSPITAL_DEPARTMENTS, TASK_PRIORITY, TASK_STATUS, label, tone } from '#convex/lib/hospital.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import PatientPicker, { type PickedPatient } from '#lib/components/domain/PatientPicker.svelte';

	const client = useConvexClient();
	const viewer = useViewer();
	let mine = $state(false);
	const q = useQuery(api.hospital.ops.tasks, () => withToken({ mine }));
	const staff = useQuery(api.hospital.common.staff, () => withToken({}));
	const rows = $derived(q.data ?? []);
	const cols = ['todo', 'in_progress', 'done'] as const;
	type Task = (typeof rows)[number];

	const blank = () => ({ id: '', title: '', description: '', assigneeId: '', department: '', priority: 'normal' as keyof typeof TASK_PRIORITY, due: '' });
	let form = $state(blank());
	let patient = $state<PickedPatient | null>(null);
	let open = $state(false);
	let busy = $state(false);
	function edit(t: Task) {
		form = { id: t._id, title: t.title, description: t.description ?? '', assigneeId: t.assigneeId ?? '', department: t.department ?? '', priority: t.priority, due: t.dueAt ? new Date(t.dueAt - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '' };
		patient = null;
		open = true;
	}
	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await client.mutation(api.hospital.ops.saveTask, { token: tok(), id: (form.id || undefined) as Id<'tasks'> | undefined, title: form.title, description: form.description || undefined, assigneeId: (form.assigneeId || undefined) as Id<'users'> | undefined, department: form.department || undefined, priority: form.priority, dueAt: form.due ? new Date(form.due).getTime() : undefined, patientId: (patient?._id || undefined) as Id<'patients'> | undefined });
			toast.success('Task saved');
			open = false;
		} catch (err) {
			toast.error(err);
		} finally {
			busy = false;
		}
	}
	const setStatus = (id: Id<'tasks'>, status: keyof typeof TASK_STATUS) => client.mutation(api.hospital.ops.setTaskStatus, { token: tok(), id, status }).catch((e) => toast.error(e));
	const overdue = (t: Task) => t.dueAt && t.dueAt < Date.now() && t.status !== 'done';
</script>

<svelte:head><title>Tasks · GBridge General Hospital</title></svelte:head>

<PageHeader eyebrow="Task Management" title="Tasks" subtitle="Assign and track work across wards and departments.">
	{#snippet actions()}
		<div class="flex gap-2"><button class={['chip', !mine && 'chip-active']} onclick={() => (mine = false)}>All tasks</button><button class={['chip', mine && 'chip-active']} onclick={() => (mine = true)}>Assigned to me</button></div>
		<button class="btn btn-primary" onclick={() => { form = blank(); patient = null; open = true; }}><Plus size={16} /> New task</button>
	{/snippet}
</PageHeader>

{#if q.isLoading}<Loading rows={5} />{:else}
	<div class="grid gap-4 lg:grid-cols-3">
		{#each cols as c (c)}
			{const list = $derived(rows.filter((t) => t.status === c))}
			<section class="rounded-3xl bg-slate-50 p-3">
				<div class="mb-3 flex items-center justify-between px-2"><p class="font-bold text-slate-700">{label(TASK_STATUS, c)}</p><span class="chip">{list.length}</span></div>
				<div class="space-y-3">
					{#each list as t (t._id)}
						<div class="card p-4">
							<div class="flex items-start justify-between gap-2">
								<button class="text-left font-semibold text-slate-900 hover:text-brand-600" onclick={() => edit(t)}>{t.title}</button>
								<Badge tone={tone(TASK_PRIORITY, t.priority)}>{label(TASK_PRIORITY, t.priority)}</Badge>
							</div>
							{#if t.description}<p class="mt-1 text-sm text-slate-600">{t.description}</p>{/if}
							<div class="mt-2 space-y-0.5 text-[11px] text-slate-500">
								{#if t.patientName}<p>Patient: <a class="font-semibold text-brand-600" href="/hospital/patients/{t.patientId}">{t.patientName}</a></p>{/if}
								<p>{t.assigneeName ? `→ ${t.assigneeName}` : 'Unassigned'}{t.department ? ` · ${t.department}` : ''}</p>
								{#if t.dueAt}<p class={[overdue(t) && 'font-semibold text-rose-600']}>Due {dateTime(t.dueAt)}{overdue(t) ? ' · overdue' : ''}</p>{/if}
								<p>From {t.createdByName}</p>
							</div>
							<div class="mt-3 flex flex-wrap gap-1">
								{#if c === 'todo'}<button class="btn btn-outline btn-sm" onclick={() => setStatus(t._id, 'in_progress')}>Start</button>{/if}
								{#if c !== 'done'}<button class="btn btn-success btn-sm" onclick={() => setStatus(t._id, 'done')}>Done</button>{/if}
								{#if c === 'done'}<button class="btn btn-ghost btn-sm" onclick={() => setStatus(t._id, 'todo')}>Reopen</button>{/if}
								{#if c !== 'done'}<button class="btn btn-ghost btn-sm text-slate-400" onclick={() => setStatus(t._id, 'cancelled')}>Cancel</button>{/if}
							</div>
						</div>
					{:else}<p class="px-2 py-6 text-center text-sm text-slate-400"><CheckSquare size={18} class="mx-auto mb-1" /> Nothing here</p>{/each}
				</div>
			</section>
		{/each}
	</div>
{/if}

<Modal bind:open title={form.id ? 'Edit task' : 'New task'} size="md">
	<form id="task" class="space-y-4" onsubmit={save}>
		<Field label="Title" required><input class="input" bind:value={form.title} required placeholder="e.g. Repeat FBC for bed MW-3 at 6pm" /></Field>
		<Field label="Details"><textarea class="input" bind:value={form.description}></textarea></Field>
		<div class="grid gap-4 sm:grid-cols-2">
			<Field label="Assign to"><select class="input select" bind:value={form.assigneeId}><option value="">Unassigned</option>{#each staff.data ?? [] as s (s._id)}<option value={s._id}>{s.name} · {s.roleLabel}</option>{/each}</select></Field>
			<Field label="Priority"><select class="input select" bind:value={form.priority}>{#each Object.entries(TASK_PRIORITY) as [k, p] (k)}<option value={k}>{p.label}</option>{/each}</select></Field>
			<Field label="Department"><select class="input select" bind:value={form.department}><option value="">—</option>{#each HOSPITAL_DEPARTMENTS as d (d)}<option>{d}</option>{/each}</select></Field>
			<Field label="Due"><input class="input" type="datetime-local" bind:value={form.due} /></Field>
		</div>
		{#if !form.id}<Field label="Related patient"><PatientPicker bind:value={patient} /></Field>{/if}
	</form>
	{#snippet footer()}<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button><button class="btn btn-primary" form="task" disabled={busy}>Save task</button>{/snippet}
</Modal>
