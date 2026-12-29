export const ssr = true;
// Live prices and structured data: rendered by the Worker on request (cached at the edge for a few minutes).
export const prerender = false;
export const load = () => ({ indexable: true });
