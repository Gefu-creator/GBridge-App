/* GBridge service worker: shows device notifications and opens the right page when one is tapped.
 * It deliberately caches nothing, so a deploy is never hidden behind a stale copy of the app. */
const ICON = '/icons/icon-192.png';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

/**
 * Web Push from the server. GBridge sends pushes WITHOUT a payload, so no patient details pass
 * through third-party push services: the alert is generic and opening it shows the real notification
 * inside the signed-in app. A JSON payload { title, body, url } is still honoured if one ever arrives.
 */
self.addEventListener('push', (event) => {
	let data = {};
	try {
		data = event.data ? event.data.json() : {};
	} catch {
		data = {};
	}
	event.waitUntil(
		self.registration.showNotification(data.title || 'GBridge Diagnostic Centers', {
			body: data.body || 'You have a new notification. Tap to open GBridge.',
			icon: ICON,
			badge: ICON,
			tag: 'gbridge-alert',
			renotify: true,
			data: { url: data.url || '/login?resume=1' }
		})
	);
});

/** Only same-origin links are followed, whatever a notification payload says. */
function safeUrl(raw) {
	try {
		const u = new URL(raw || '/', self.location.origin);
		return u.origin === self.location.origin ? u.href : self.location.origin + '/';
	} catch {
		return self.location.origin + '/';
	}
}

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const url = safeUrl(event.notification.data && event.notification.data.url);
	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
			for (const w of windows) {
				if (new URL(w.url).origin === self.location.origin && 'focus' in w) {
					if ('navigate' in w) w.navigate(url).catch(() => {});
					return w.focus();
				}
			}
			return self.clients.openWindow(url);
		})
	);
});
