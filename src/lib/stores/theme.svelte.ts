import { browser } from '$app/env';

/**
 * Light / dark theme. Follows the device setting until the user picks one,
 * then remembers the choice in localStorage. `src/app.html` applies the saved
 * theme before the first paint so the page never flashes the wrong colours.
 */
export type ThemeChoice = 'light' | 'dark' | 'system';
const KEY = 'gbridge.theme';
const media = browser ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function read(): ThemeChoice {
	if (!browser) return 'system';
	const v = localStorage.getItem(KEY);
	return v === 'light' || v === 'dark' ? v : 'system';
}

class Theme {
	choice = $state<ThemeChoice>(read());
	#systemDark = $state(media?.matches ?? false);
	/** The theme actually shown. */
	resolved = $derived<'light' | 'dark'>(this.choice === 'system' ? (this.#systemDark ? 'dark' : 'light') : this.choice);

	constructor() {
		media?.addEventListener('change', (e) => {
			this.#systemDark = e.matches;
			this.#apply();
		});
	}

	set(choice: ThemeChoice) {
		this.choice = choice;
		if (choice === 'system') localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, choice);
		this.#apply();
	}

	toggle() {
		this.set(this.resolved === 'dark' ? 'light' : 'dark');
	}

	#apply() {
		if (!browser) return;
		const dark = this.resolved === 'dark';
		document.documentElement.classList.toggle('dark', dark);
		document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
		document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#070d1c' : '#0b1f4d');
	}
}

export const theme = new Theme();
