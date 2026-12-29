// The app is a realtime client of Convex: it renders in the browser.
export const ssr = false;
/**
 * App screens without an id in the address are built once at deploy time and served as static files,
 * so opening or refreshing them never runs the Worker. Pages that need the Worker opt out with
 * `prerender = false`: the public pages (live prices, structured data), crawler files, and every
 * page with an id in its address ([id], [token] or [code] folders).
 */
export const prerender = true;
