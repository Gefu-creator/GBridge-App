import type { Component } from 'svelte';
import {
	Bell,
	Building,
	ClipboardList,
	FileChartColumn,
	FlaskConical,
	LayoutDashboard,
	ScrollText,
	Send,
	Settings,
	ShieldCheck,
	Stethoscope,
	TestTubes,
	UserCog,
	UserRound,
	Users,
	Wallet,
	BadgePercent
} from '@lucide/svelte';
import { ADMIN_ROLES, CLINIC_ROLES, LAB_ROLES, type Role } from '#convex/lib/constants.ts';

export type NavItem = {
	label: string;
	href?: string;
	icon: Component<any>;
	roles?: Role[];
	badge?: string;
	children?: { label: string; href: string; roles?: Role[] }[];
};

export const LAB_NAV: NavItem[] = [
	{ label: 'Overview', href: '/lab', icon: LayoutDashboard },
	{
		label: 'Test Requests',
		icon: ClipboardList,
		badge: 'requested',
		children: [
			{ label: 'All Requests', href: '/lab/orders' },
			{ label: 'New Request', href: '/lab/orders/new' },
			{ label: 'Walk-in Desk', href: '/lab/walk-in' }
		]
	},
	{ label: 'Results & Reports', href: '/lab/results', icon: FlaskConical, badge: 'awaiting_certification' },
	{ label: 'Patients', href: '/lab/patients', icon: Users },
	{
		label: 'Partner Clinics',
		icon: Building,
		children: [
			{ label: 'All Clinics', href: '/lab/clinics' },
			{ label: 'Onboard Clinic', href: '/lab/clinics/new', roles: [...ADMIN_ROLES, 'receptionist'] },
			{ label: 'Discount Rules', href: '/lab/discounts' }
		]
	},
	{ label: 'Billing & Payments', href: '/lab/billing', icon: Wallet },
	{ label: 'Test Catalog', href: '/lab/catalog', icon: TestTubes },
	{ label: 'Message Outbox', href: '/lab/messages', icon: Send },
	{ label: 'Notifications', href: '/lab/notifications', icon: Bell },
	{ label: 'Admin Console', href: '/admin', icon: ShieldCheck, roles: ADMIN_ROLES }
];

export const ADMIN_NAV: NavItem[] = [
	{ label: 'Console Overview', href: '/admin', icon: ShieldCheck },
	{ label: 'Users & Roles', href: '/admin/users', icon: UserCog },
	{ label: 'Audit Trail', href: '/admin/audit', icon: ScrollText },
	{ label: 'System Settings', href: '/admin/settings', icon: Settings },
	{ label: 'Back to Lab', href: '/lab', icon: FlaskConical }
];

export const CLINIC_NAV: NavItem[] = [
	{ label: 'Overview', href: '/clinic', icon: LayoutDashboard },
	{
		label: 'Test Requests',
		icon: ClipboardList,
		children: [
			{ label: 'All Requests', href: '/clinic/requests' },
			{ label: 'New Request', href: '/clinic/requests/new' }
		]
	},
	{ label: 'Patients', href: '/clinic/patients', icon: Users },
	{ label: 'Results', href: '/clinic/reports', icon: FileChartColumn },
	{ label: 'Doctors & Nurses', href: '/clinic/practitioners', icon: Stethoscope },
	{ label: 'Partner Discounts', href: '/clinic/discounts', icon: BadgePercent },
	{ label: 'Billing', href: '/clinic/billing', icon: Wallet },
	{ label: 'Clinic Profile', href: '/clinic/profile', icon: Building },
	{ label: 'Notifications', href: '/clinic/notifications', icon: Bell }
];

export const PATIENT_NAV: NavItem[] = [
	{ label: 'Overview', href: '/patient', icon: LayoutDashboard },
	{ label: 'Tests & Reports', href: '/patient/reports', icon: FileChartColumn },
	{ label: 'Invoices & Payments', href: '/patient/billing', icon: Wallet },
	{ label: 'My Profile', href: '/patient/profile', icon: UserRound },
	{ label: 'Notifications', href: '/patient/notifications', icon: Bell }
];

export function homeFor(role: string) {
	if (LAB_ROLES.includes(role as Role)) return '/lab';
	if (CLINIC_ROLES.includes(role as Role)) return '/clinic';
	return '/patient';
}
