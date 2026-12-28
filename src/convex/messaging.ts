import { v } from 'convex/values';
import { internalAction, internalMutation, internalQuery, mutation, query } from './_generated/server';
import { internal } from './_generated/api';
import { requireLab, audit } from './lib/server';

/**
 * Outbound delivery. Email goes through Resend, WhatsApp through the
 * Meta WhatsApp Cloud API. When the provider keys are not configured the
 * message is recorded as "simulated" so every workflow can be exercised
 * end-to-end in development without sending anything.
 */

/** Messages that carry passwords or reset links: never shown in the outbox. */
const SENSITIVE_KINDS = new Set(['credentials', 'password_reset']);
const REDACTED = 'Contains sign-in details. Hidden for security after delivery.';

export const getMessage = internalQuery({
	args: { messageId: v.id('messages') },
	handler: (ctx, { messageId }) => ctx.db.get(messageId)
});

export const markMessage = internalMutation({
	args: {
		messageId: v.id('messages'),
		status: v.union(v.literal('sent'), v.literal('simulated'), v.literal('failed')),
		error: v.optional(v.string())
	},
	handler: async (ctx, { messageId, status, error }) => {
		const msg = await ctx.db.get(messageId);
		// Once delivered, drop passwords and reset links from the stored copy.
		const scrub = status === 'sent' && msg && SENSITIVE_KINDS.has(msg.kind);
		await ctx.db.patch(messageId, {
			status,
			error,
			sentAt: Date.now(),
			...(scrub ? { body: REDACTED, link: undefined } : {})
		});
	}
});

function emailHtml(subject: string, body: string, link?: string) {
	const paragraphs = body
		.split('\n')
		.filter(Boolean)
		.map((p) => `<p style="margin:0 0 12px;color:#334155;font-size:15px;line-height:1.6">${p}</p>`)
		.join('');
	const button = link
		? `<a href="${link}" style="display:inline-block;margin-top:8px;padding:12px 22px;border-radius:999px;background:linear-gradient(90deg,#0ea5e9,#2563eb);color:#fff;text-decoration:none;font-weight:600">Open securely</a>`
		: '';
	return `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Segoe UI,Arial,sans-serif">
<div style="max-width:560px;margin:24px auto;background:#fff;border-radius:18px;overflow:hidden;border:1px solid #e2e8f0">
<div style="padding:22px 28px;background:linear-gradient(120deg,#0b1f4d,#1d4ed8 60%,#0ea5e9);color:#fff">
<div style="font-size:18px;font-weight:700">GBridge Diagnostic Centers</div>
<div style="font-size:12px;opacity:.8">Precision diagnostics. Trusted results.</div></div>
<div style="padding:28px"><h2 style="margin:0 0 16px;font-size:18px;color:#0f172a">${subject}</h2>${paragraphs}${button}</div>
<div style="padding:16px 28px;background:#f8fafc;color:#94a3b8;font-size:12px">This message contains confidential health information intended only for the addressee.</div>
</div></body></html>`;
}

function normalizeWhatsapp(to: string) {
	let d = to.replace(/[^\d]/g, '');
	if (d.startsWith('0')) d = '234' + d.slice(1);
	return d;
}

export const dispatch = internalAction({
	args: { messageId: v.id('messages') },
	handler: async (ctx, { messageId }) => {
		const msg = await ctx.runQuery(internal.messaging.getMessage, { messageId });
		if (!msg || msg.status !== 'queued') return;
		try {
			if (msg.channel === 'email') {
				const key = process.env.RESEND_API_KEY;
				if (!key) {
					await ctx.runMutation(internal.messaging.markMessage, { messageId, status: 'simulated' });
					return;
				}
				const res = await fetch('https://api.resend.com/emails', {
					method: 'POST',
					headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
					body: JSON.stringify({
						from: process.env.EMAIL_FROM ?? 'GBridge Diagnostics <onboarding@resend.dev>',
						to: [msg.to],
						subject: msg.subject ?? 'GBridge Diagnostic Centers',
						html: emailHtml(msg.subject ?? '', msg.body, msg.link)
					})
				});
				if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
			} else {
				const token = process.env.WHATSAPP_TOKEN;
				const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
				if (!token || !phoneId) {
					await ctx.runMutation(internal.messaging.markMessage, { messageId, status: 'simulated' });
					return;
				}
				const text = `*${msg.subject ?? 'GBridge Diagnostics'}*\n\n${msg.body}${msg.link ? `\n\n${msg.link}` : ''}`;
				const res = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
					method: 'POST',
					headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
					body: JSON.stringify({
						messaging_product: 'whatsapp',
						to: normalizeWhatsapp(msg.to),
						type: 'text',
						text: { preview_url: true, body: text.slice(0, 4000) }
					})
				});
				if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${await res.text()}`);
			}
			await ctx.runMutation(internal.messaging.markMessage, { messageId, status: 'sent' });
		} catch (e) {
			await ctx.runMutation(internal.messaging.markMessage, {
				messageId,
				status: 'failed',
				error: e instanceof Error ? e.message.slice(0, 500) : String(e)
			});
		}
	}
});

export const outbox = query({
	args: { token: v.string(), status: v.optional(v.string()), limit: v.optional(v.number()) },
	handler: async (ctx, { token, status, limit }) => {
		await requireLab(ctx, token);
		const rows = (await ctx.db.query('messages').order('desc').take(limit ?? 300)).map((r) =>
			SENSITIVE_KINDS.has(r.kind) ? { ...r, body: REDACTED.replace(' after delivery', ''), link: undefined } : r
		);
		return status ? rows.filter((r) => r.status === status) : rows;
	}
});

export const retry = mutation({
	args: { token: v.string(), messageId: v.id('messages') },
	handler: async (ctx, { token, messageId }) => {
		const viewer = await requireLab(ctx, token);
		await ctx.db.patch(messageId, { status: 'queued', error: undefined });
		await ctx.scheduler.runAfter(0, internal.messaging.dispatch, { messageId });
		await audit(ctx, viewer, 'retry_message', 'messages', messageId);
	}
});

export const providers = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireLab(ctx, token);
		return {
			email: !!process.env.RESEND_API_KEY,
			whatsapp: !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
			paystack: !!process.env.PAYSTACK_SECRET_KEY,
			siteUrl: process.env.SITE_URL ?? 'http://localhost:5173'
		};
	}
});
