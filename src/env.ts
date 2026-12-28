import { defineEnvVars } from '@sveltejs/kit/env';

/**
 * Environment variables for the SvelteKit app (SvelteKit 3 explicit env).
 * PUBLIC_CONVEX_URL is written to .env.local by `npx convex dev`; set it in
 * Cloudflare (build environment) for production deployments.
 */
export const variables = defineEnvVars({
	PUBLIC_CONVEX_URL: {
		public: true,
		static: true,
		schema: (value) => {
			if (!value) throw new Error('PUBLIC_CONVEX_URL is not set. Run `npx convex dev` or add it to your environment.');
			return value;
		}
	}
});
