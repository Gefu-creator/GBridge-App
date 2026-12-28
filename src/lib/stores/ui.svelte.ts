import { browser } from '$app/env';

class UI {
	collapsed = $state(browser ? localStorage.getItem('gbridge.collapsed') === '1' : false);
	mobileNav = $state(false);

	toggleCollapsed() {
		this.collapsed = !this.collapsed;
		localStorage.setItem('gbridge.collapsed', this.collapsed ? '1' : '0');
	}
}

export const ui = new UI();
