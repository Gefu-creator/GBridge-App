import { httpRouter } from 'convex/server';
import { httpAction } from './_generated/server';
import { internal } from './_generated/api';
import { hmacSha512Hex, safeEqual } from './lib/server';

const http = httpRouter();

/** Paystack webhook — set https://<deployment>.convex.site/paystack/webhook in the Paystack dashboard. */
http.route({
	path: '/paystack/webhook',
	method: 'POST',
	handler: httpAction(async (ctx, req) => {
		const secret = process.env.PAYSTACK_SECRET_KEY;
		if (!secret) return new Response('not configured', { status: 404 });
		const raw = await req.text();
		const signature = req.headers.get('x-paystack-signature') ?? '';
		if (!safeEqual(await hmacSha512Hex(secret, raw), signature.toLowerCase())) return new Response('bad signature', { status: 401 });
		let event: {
			event: string;
			data: { reference: string; amount: number; metadata?: { payToken?: string; channel?: string } };
		};
		try {
			event = JSON.parse(raw);
		} catch {
			return new Response('bad payload', { status: 400 });
		}
		if (event.event === 'charge.success' && event.data.metadata?.payToken) {
			try {
				await ctx.runMutation(internal.billing.recordGatewayPayment, {
					payToken: event.data.metadata.payToken,
					amount: event.data.amount / 100,
					reference: event.data.reference,
					gateway: 'paystack',
					channel: event.data.metadata.channel === 'in_app' ? 'in_app' : 'payment_link'
				});
			} catch (e) {
				console.error('paystack webhook', e);
			}
		}
		return new Response('ok', { status: 200 });
	})
});

export default http;
