import { defineConfig } from 'vitest/config';

// Backend tests run against convex-test's in-memory Convex backend. This file
// takes precedence over vite.config.ts for Vitest, so the SvelteKit plugin is
// not loaded for tests.
export default defineConfig({
	test: {
		environment: 'edge-runtime',
		include: ['src/tests/**/*.test.ts'],
		server: { deps: { inline: ['convex-test'] } }
	}
});
