// Apply the saved or device theme before first paint (see src/lib/stores/theme.svelte.ts).
// A static file rather than an inline script, so app pages can be served as prebuilt files.
(function () {
	try {
		var t = localStorage.getItem('gbridge.theme');
		var dark = t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
		if (dark) {
			document.documentElement.classList.add('dark');
			document.documentElement.style.colorScheme = 'dark';
		}
	} catch (e) {}
})();
