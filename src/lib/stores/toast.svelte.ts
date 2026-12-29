/**
 * One toast system for the whole app. Every screen calls `toast.success/info/warning/error`
 * and the single <Toaster> in the root layout renders them, so there are no per-page toast blocks.
 * Toasts pause while hovered or focused, repeat messages are merged, and at most four show at once.
 */
export type ToastKind = 'success' | 'error' | 'info' | 'warning';
export type ToastAction = { label: string; run: () => void };
export type Toast = {
	id: number;
	kind: ToastKind;
	title: string;
	body?: string;
	action?: ToastAction;
	/** How many times the same message arrived while it was showing. */
	count: number;
	duration: number;
	/** Time left before it closes; frozen while paused. */
	remaining: number;
	paused: boolean;
	startedAt: number;
};
type Options = { body?: string; duration?: number; action?: ToastAction };

const MAX = 4;
const DEFAULT_MS: Record<ToastKind, number> = { success: 4200, info: 5000, warning: 6500, error: 7000 };

class Toasts {
	items = $state<Toast[]>([]);
	#id = 0;
	#timers = new Map<number, ReturnType<typeof setTimeout>>();

	push(kind: ToastKind, title: string, bodyOrOptions?: string | Options, ms?: number) {
		const o: Options = typeof bodyOrOptions === 'string' ? { body: bodyOrOptions, duration: ms } : { ...bodyOrOptions, duration: bodyOrOptions?.duration ?? ms };
		const duration = o.duration ?? DEFAULT_MS[kind];
		const same = this.items.find((t) => t.kind === kind && t.title === title && t.body === o.body);
		if (same) {
			same.count += 1;
			this.#restart(same, duration);
			return same.id;
		}
		const id = ++this.#id;
		const t: Toast = { id, kind, title, body: o.body, action: o.action, count: 1, duration, remaining: duration, paused: false, startedAt: Date.now() };
		this.items.push(t);
		while (this.items.length > MAX) this.dismiss(this.items[0].id);
		this.#schedule(this.items[this.items.length - 1]);
		return id;
	}
	success = (title: string, body?: string | Options) => this.push('success', title, body);
	info = (title: string, body?: string | Options) => this.push('info', title, body);
	warning = (title: string, body?: string | Options) => this.push('warning', title, body);
	error = (e: unknown, fallback = 'Something went wrong', options?: Options) => this.push('error', errorText(e, fallback), options);

	/** Shows progress for a promise: a "working" toast, then success or the error. */
	async promise<T>(p: Promise<T>, m: { loading: string; success: string | ((v: T) => string); error?: string }) {
		const id = this.push('info', m.loading, { duration: 60_000 });
		try {
			const v = await p;
			this.dismiss(id);
			this.success(typeof m.success === 'function' ? m.success(v) : m.success);
			return v;
		} catch (e) {
			this.dismiss(id);
			this.error(e, m.error);
			throw e;
		}
	}

	pause(id: number) {
		const t = this.items.find((x) => x.id === id);
		if (!t || t.paused) return;
		clearTimeout(this.#timers.get(id));
		t.remaining = Math.max(0, t.remaining - (Date.now() - t.startedAt));
		t.paused = true;
	}
	resume(id: number) {
		const t = this.items.find((x) => x.id === id);
		if (!t || !t.paused) return;
		t.paused = false;
		t.startedAt = Date.now();
		this.#schedule(t);
	}
	dismiss(id: number) {
		clearTimeout(this.#timers.get(id));
		this.#timers.delete(id);
		this.items = this.items.filter((t) => t.id !== id);
	}
	clear() {
		for (const t of this.items) clearTimeout(this.#timers.get(t.id));
		this.#timers.clear();
		this.items = [];
	}

	#schedule(t: Toast) {
		this.#timers.set(t.id, setTimeout(() => this.dismiss(t.id), t.remaining));
	}
	#restart(t: Toast, duration: number) {
		clearTimeout(this.#timers.get(t.id));
		t.duration = duration;
		t.remaining = duration;
		t.startedAt = Date.now();
		t.paused = false;
		this.#schedule(t);
	}
}

export function errorText(e: unknown, fallback = 'Something went wrong') {
	if (e && typeof e === 'object' && 'data' in e && typeof (e as { data: unknown }).data === 'string')
		return (e as { data: string }).data;
	if (e instanceof Error) {
		const m = e.message.match(/Uncaught ConvexError: (.*?)(\n|$)/);
		if (m) return m[1];
		if (/Server Error/.test(e.message)) return fallback;
		if (/Failed to fetch|NetworkError|network/i.test(e.message)) return 'You appear to be offline. Check your connection and try again.';
		return e.message;
	}
	return fallback;
}

export const toast = new Toasts();
