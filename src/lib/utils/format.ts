import { ORDER_STATUS, PAYMENT_STATUS } from '#convex/lib/constants.ts';

export const naira = (n: number | undefined | null, decimals = 2) =>
	`₦${(n ?? 0).toLocaleString('en-NG', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;

export const nairaShort = (n: number) => {
	if (Math.abs(n) >= 1_000_000) return `₦${(n / 1_000_000).toFixed(1)}M`;
	if (Math.abs(n) >= 1_000) return `₦${(n / 1_000).toFixed(1)}k`;
	return `₦${n.toFixed(0)}`;
};

export const date = (t: number | string | undefined | null) =>
	t ? new Date(t).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

export const dateTime = (t: number | undefined | null) =>
	t
		? new Date(t).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
		: '—';

export const time = (t: number) => new Date(t).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' });

export function ago(t: number) {
	const s = Math.round((Date.now() - t) / 1000);
	if (s < 60) return 'just now';
	if (s < 3600) return `${Math.floor(s / 60)}m ago`;
	if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
	if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
	return date(t);
}

export function age(dob: string | undefined) {
	if (!dob) return '—';
	const d = new Date(dob);
	const now = new Date();
	let a = now.getFullYear() - d.getFullYear();
	if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) a--;
	return a < 1 ? `${Math.max(0, Math.floor((now.getTime() - d.getTime()) / 2.63e9))} mo` : `${a} yrs`;
}

export const initials = (name: string) =>
	name
		.replace(/^(Dr|Nurse|Mr|Mrs|Ms|Prof)\.?\s+/i, '')
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0]?.toUpperCase())
		.join('');

export const statusLabel = (s: string) => ORDER_STATUS[s as keyof typeof ORDER_STATUS]?.label ?? s.replace(/_/g, ' ');
export const statusTone = (s: string) => ORDER_STATUS[s as keyof typeof ORDER_STATUS]?.tone ?? 'slate';
export const payLabel = (s: string) => PAYMENT_STATUS[s as keyof typeof PAYMENT_STATUS]?.label ?? s;
export const payTone = (s: string) => PAYMENT_STATUS[s as keyof typeof PAYMENT_STATUS]?.tone ?? 'slate';

export const TONES: Record<string, string> = {
	amber: 'bg-amber-50 text-amber-700 ring-amber-200',
	sky: 'bg-sky-50 text-sky-700 ring-sky-200',
	cyan: 'bg-cyan-50 text-cyan-700 ring-cyan-200',
	green: 'bg-green-50 text-green-700 ring-green-200',
	orange: 'bg-orange-50 text-orange-700 ring-orange-200',
	teal: 'bg-teal-50 text-teal-700 ring-teal-200',
	emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
	slate: 'bg-slate-100 text-slate-600 ring-slate-200',
	rose: 'bg-rose-50 text-rose-700 ring-rose-200',
	brand: 'bg-brand-50 text-brand-700 ring-brand-200'
};

const AVATAR = ['bg-orange-500', 'bg-brand-500', 'bg-green-500', 'bg-emerald-500', 'bg-rose-500', 'bg-cyan-500', 'bg-teal-500', 'bg-amber-500'];
export const avatarColor = (s: string) => AVATAR[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR.length];

export const todayISO = () => new Date().toISOString().slice(0, 10);

/** A timestamp as the value of a `datetime-local` input, in the viewer's own time. */
export const toLocalInput = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export function waLink(phone: string, text: string) {
	let d = phone.replace(/[^\d]/g, '');
	if (d.startsWith('0')) d = '234' + d.slice(1);
	return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}

export function copy(text: string) {
	return navigator.clipboard.writeText(text);
}
