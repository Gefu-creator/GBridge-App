// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {}
	/** Set by vite.config.ts: the day this build was made, used as the honest lastmod of unchanged pages. */
	const __BUILD_DATE__: string;
}
export {};
