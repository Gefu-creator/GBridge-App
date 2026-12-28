export type Toast = { id: number; kind: 'success' | 'error' | 'info'; title: string; body?: string };

class Toasts {
	items = $state<Toast[]>([]);
	#id = 0;

	push(kind: Toast['kind'], title: string, body?: string, ms = 4200) {
		const id = ++this.#id;
		this.items.push({ id, kind, title, body });
		setTimeout(() => this.dismiss(id), ms);
	}
	success = (title: string, body?: string) => this.push('success', title, body);
	info = (title: string, body?: string) => this.push('info', title, body);
	error = (e: unknown, fallback = 'Something went wrong') => this.push('error', errorText(e, fallback), undefined, 6500);
	dismiss(id: number) {
		this.items = this.items.filter((t) => t.id !== id);
	}
}

export function errorText(e: unknown, fallback = 'Something went wrong') {
	if (e && typeof e === 'object' && 'data' in e && typeof (e as { data: unknown }).data === 'string')
		return (e as { data: string }).data;
	if (e instanceof Error) {
		const m = e.message.match(/Uncaught ConvexError: (.*?)(\n|$)/);
		if (m) return m[1];
		if (/Server Error/.test(e.message)) return fallback;
		return e.message;
	}
	return fallback;
}

export const toast = new Toasts();
