import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-cloudflare';
import { defineConfig, loadEnv } from 'vite';

/** Where the browser may open connections to: this site plus the Convex deployment (HTTPS and its websocket). */
function convexOrigins(mode: string): `${string}.${string}`[] {
	const url = loadEnv(mode, process.cwd(), '')['PUBLIC_CONVEX_URL'];
	try {
		const u = new URL(url);
		return [u.origin, `${u.protocol === 'https:' ? 'wss' : 'ws'}://${u.host}`] as `${string}.${string}`[];
	} catch {
		return [];
	}
}

export default defineConfig(({ command, mode }) => ({
	plugins: [
		tailwindcss(),
		sveltekit({
			adapter: adapter(),
			compilerOptions: { runes: true },
			// The Content-Security-Policy is built for production only: the dev server needs eval and HMR sockets.
			// 'auto': pages rendered by the Worker get a per-request nonce; prebuilt app pages get script hashes.
			csp:
				command === 'build'
					? {
							mode: 'auto',
							directives: {
								'default-src': ['self'],
								'script-src': ['self'],
								'style-src': ['self', 'unsafe-inline'],
								'img-src': ['self', 'data:', 'blob:'],
								'font-src': ['self', 'data:'],
								'connect-src': ['self', ...convexOrigins(mode)],
								'worker-src': ['self'],
								'manifest-src': ['self'],
								'object-src': ['none'],
								'base-uri': ['self'],
								'form-action': ['self'],
								'frame-ancestors': ['none']
							}
						}
					: undefined
		})
	],
	define: { __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)) },
	server: { port: 5173 }
}));
