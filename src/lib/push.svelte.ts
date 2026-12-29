import { browser } from '$app/env';
import type { ConvexClient } from 'convex/browser';
import { api } from '#lib/convex.ts';

/**
 * Device alerts. The service worker (static/sw.js) is registered once per visit. When the user
 * switches alerts on (always from a click, never on page load) we ask for notification permission and,
 * if the deployment has VAPID keys, subscribe this browser to Web Push so alerts arrive even with the
 * app closed. Without keys, alerts still appear while a GBridge tab is open in the background.
 */
const PREF = 'gbridge.deviceAlerts';

function keyBytes(b64: string) {
	const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4));
	return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

class DeviceAlerts {
	supported = $state(false);
	permission = $state<NotificationPermission>('default');
	enabled = $state(false);
	/** True when this browser has a server-side Web Push subscription. */
	pushing = $state(false);
	busy = $state(false);
	#reg: ServiceWorkerRegistration | undefined;

	async init() {
		if (!browser || this.#reg !== undefined) return;
		this.supported = 'serviceWorker' in navigator && 'Notification' in window;
		if (!this.supported) return;
		this.permission = Notification.permission;
		this.enabled = localStorage.getItem(PREF) === 'on' && this.permission === 'granted';
		try {
			this.#reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
			const sub = await this.#reg.pushManager?.getSubscription();
			this.pushing = !!sub && this.enabled;
		} catch {
			// A blocked or unsupported service worker only disables device alerts.
		}
	}

	async enable(client: ConvexClient, token: string) {
		if (!this.supported || this.busy) return false;
		this.busy = true;
		try {
			this.permission = await Notification.requestPermission();
			if (this.permission !== 'granted') return false;
			this.enabled = true;
			localStorage.setItem(PREF, 'on');
			const key = await client.query(api.push.publicKey, {});
			const reg = this.#reg ?? (await navigator.serviceWorker.ready);
			if (key && reg.pushManager) {
				const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
				await client.mutation(api.push.subscribe, { token, endpoint: sub.endpoint, userAgent: navigator.userAgent });
				this.pushing = true;
			}
			return true;
		} catch {
			// Permission granted but push subscription failed (e.g. no push service): tab alerts still work.
			this.pushing = false;
			return this.enabled;
		} finally {
			this.busy = false;
		}
	}

	/** Switches alerts off for this browser. Also called on sign-out so a shared computer stops receiving them. */
	async disable(client: ConvexClient, token: string | null, keepPreference = false) {
		if (!keepPreference) {
			this.enabled = false;
			if (browser) localStorage.removeItem(PREF);
		}
		this.pushing = false;
		try {
			const sub = await this.#reg?.pushManager?.getSubscription();
			if (sub) {
				if (token) await client.mutation(api.push.unsubscribe, { token, endpoint: sub.endpoint }).catch(() => {});
				await sub.unsubscribe();
			}
		} catch {
			/* nothing to clean up */
		}
	}

	/** Shows an alert for a new notification when the tab is in the background and Web Push is not covering it. */
	async show(title: string, body: string, link?: string) {
		if (!this.enabled || this.pushing || this.permission !== 'granted' || !document.hidden) return;
		const reg = this.#reg ?? (await navigator.serviceWorker.getRegistration());
		await reg?.showNotification(title, { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: 'gbridge-alert', data: { url: link ?? '/login?resume=1' } });
	}
}

export const deviceAlerts = new DeviceAlerts();
