import { v } from 'convex/values';
import { internalAction, internalMutation, internalQuery, mutation, query } from './_generated/server';
import { internal } from './_generated/api';
import { requireViewer } from './lib/server';

/**
 * Device alerts by Web Push (RFC 8030) with VAPID (RFC 8292), signed with Web Crypto.
 * Pushes are sent WITHOUT a payload: the phone only learns "you have a GBridge notification",
 * so no patient names or results ever pass through Google, Apple or Mozilla push services.
 * Enabled only when VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are set on the deployment
 * (`npm run vapid` prints a key pair). Without them the app falls back to in-app and tab alerts.
 */

const MAX_PER_USER = 10;

export function pushConfigured() {
	return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}

export const publicKey = query({
	args: {},
	handler: async () => (pushConfigured() ? (process.env.VAPID_PUBLIC_KEY as string) : null)
});

export const subscribe = mutation({
	args: { token: v.string(), endpoint: v.string(), userAgent: v.optional(v.string()) },
	handler: async (ctx, { token, endpoint, userAgent }) => {
		const viewer = await requireViewer(ctx, token);
		let url: URL;
		try {
			url = new URL(endpoint);
		} catch {
			throw new Error('Invalid push endpoint');
		}
		if (url.protocol !== 'https:' || endpoint.length > 1000) throw new Error('Invalid push endpoint');
		const existing = await ctx.db
			.query('pushSubscriptions')
			.withIndex('by_endpoint', (q) => q.eq('endpoint', endpoint))
			.unique();
		if (existing) {
			await ctx.db.patch('pushSubscriptions', existing._id, { userId: viewer._id, failures: 0, userAgent: userAgent?.slice(0, 200) });
			return;
		}
		const mine = await ctx.db
			.query('pushSubscriptions')
			.withIndex('by_user', (q) => q.eq('userId', viewer._id))
			.take(MAX_PER_USER + 1);
		if (mine.length >= MAX_PER_USER) await ctx.db.delete('pushSubscriptions', mine[0]._id);
		await ctx.db.insert('pushSubscriptions', { userId: viewer._id, endpoint, userAgent: userAgent?.slice(0, 200), failures: 0 });
	}
});

export const unsubscribe = mutation({
	args: { token: v.string(), endpoint: v.string() },
	handler: async (ctx, { token, endpoint }) => {
		const viewer = await requireViewer(ctx, token);
		const row = await ctx.db
			.query('pushSubscriptions')
			.withIndex('by_endpoint', (q) => q.eq('endpoint', endpoint))
			.unique();
		if (row && row.userId === viewer._id) await ctx.db.delete('pushSubscriptions', row._id);
	}
});

export const targets = internalQuery({
	args: { userIds: v.array(v.id('users')) },
	handler: async (ctx, { userIds }) => {
		const out: { id: string; endpoint: string }[] = [];
		for (const userId of userIds.slice(0, 200)) {
			const subs = await ctx.db
				.query('pushSubscriptions')
				.withIndex('by_user', (q) => q.eq('userId', userId))
				.take(MAX_PER_USER);
			for (const s of subs) out.push({ id: s._id, endpoint: s.endpoint });
		}
		return out;
	}
});

export const recordResult = internalMutation({
	args: { id: v.id('pushSubscriptions'), ok: v.boolean(), gone: v.boolean() },
	handler: async (ctx, { id, ok, gone }) => {
		const row = await ctx.db.get('pushSubscriptions', id);
		if (!row) return;
		if (gone || (!ok && row.failures >= 4)) return await ctx.db.delete('pushSubscriptions', id);
		await ctx.db.patch('pushSubscriptions', id, ok ? { failures: 0, lastSentAt: Date.now() } : { failures: row.failures + 1 });
	}
});

export const deliver = internalAction({
	args: { userIds: v.array(v.id('users')) },
	handler: async (ctx, { userIds }) => {
		if (!pushConfigured()) return { sent: 0, skipped: true };
		const subs = await ctx.runQuery(internal.push.targets, { userIds });
		let sent = 0;
		for (const s of subs) {
			try {
				const res = await fetch(s.endpoint, {
					method: 'POST',
					headers: { TTL: '86400', Urgency: 'normal', Topic: 'gbridge', 'Content-Length': '0', Authorization: await vapidHeader(s.endpoint) }
				});
				const gone = res.status === 404 || res.status === 410;
				await ctx.runMutation(internal.push.recordResult, { id: s.id as never, ok: res.ok, gone });
				if (res.ok) sent++;
			} catch {
				await ctx.runMutation(internal.push.recordResult, { id: s.id as never, ok: false, gone: false });
			}
		}
		return { sent, skipped: false };
	}
});

// ── VAPID (ES256 JWT) ────────────────────────────────────────────
function b64url(bytes: Uint8Array) {
	let s = '';
	for (const b of bytes) s += String.fromCharCode(b);
	return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s: string) {
	const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
	return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

let keyCache: { raw: string; key: CryptoKey } | undefined;
async function signingKey() {
	const pub = process.env.VAPID_PUBLIC_KEY as string;
	const priv = process.env.VAPID_PRIVATE_KEY as string;
	if (keyCache?.raw === pub + priv) return keyCache.key;
	const point = fromB64url(pub);
	if (point.length !== 65 || point[0] !== 4) throw new Error('VAPID_PUBLIC_KEY must be an uncompressed P-256 point');
	const key = await crypto.subtle.importKey(
		'jwk',
		{ kty: 'EC', crv: 'P-256', x: b64url(point.slice(1, 33)), y: b64url(point.slice(33, 65)), d: priv, ext: false },
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['sign']
	);
	keyCache = { raw: pub + priv, key };
	return key;
}

export async function vapidHeader(endpoint: string) {
	const enc = new TextEncoder();
	const header = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
	const claims = b64url(
		enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: process.env.VAPID_SUBJECT }))
	);
	const input = `${header}.${claims}`;
	const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await signingKey(), enc.encode(input)));
	return `vapid t=${input}.${b64url(sig)}, k=${process.env.VAPID_PUBLIC_KEY}`;
}
