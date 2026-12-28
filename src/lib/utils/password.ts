/** Mirrors `assertPasswordPolicy` in `src/convex/lib/server.ts`. */
export const passwordOk = (p: string) => p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);
