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
	BadgePercent,
	Hospital,
	CalendarClock,
	BedDouble,
	Pill,
	ShieldPlus,
	Receipt,
	ListChecks,
	Clock3,
	Workflow,
	Building2,
	Microscope,
	Tags
} from '@lucide/svelte';
import { ADMIN_ROLES, CLINIC_ROLES, HOSPITAL_ROLES, LAB_BOOKING_ROLES, LAB_ROLES, type Role } from '#convex/lib/constants.ts';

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
	{ label: 'Appointments', href: '/lab/appointments', icon: CalendarClock, badge: 'appointments', roles: LAB_BOOKING_ROLES },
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
	{ label: 'General Hospital', href: '/hospital', icon: Hospital, roles: ['super_admin'] },
	{ label: 'Admin Console', href: '/admin', icon: ShieldCheck, roles: ADMIN_ROLES }
];

export const ADMIN_NAV: NavItem[] = [
	{ label: 'Console Overview', href: '/admin', icon: ShieldCheck },
	{ label: 'Users & Roles', href: '/admin/users', icon: UserCog },
	{ label: 'Test Pricing', href: '/admin/pricing', icon: BadgePercent },
	{ label: 'Automations', href: '/admin/automations', icon: Workflow },
	{ label: 'Audit Trail', href: '/admin/audit', icon: ScrollText },
	{ label: 'System Settings', href: '/admin/settings', icon: Settings },
	{ label: 'General Hospital', href: '/hospital', icon: Hospital },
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
	{ label: 'Appointments', href: '/patient/appointments', icon: CalendarClock, badge: 'appointments' },
	{ label: 'Tests & Reports', href: '/patient/reports', icon: FileChartColumn },
	{ label: 'Invoices & Payments', href: '/patient/billing', icon: Wallet },
	{ label: 'My Profile', href: '/patient/profile', icon: UserRound },
	{ label: 'Notifications', href: '/patient/notifications', icon: Bell }
];

const H_ADMIN: Role[] = ['super_admin', 'hospital_admin'];
const H_NHIS: Role[] = ['super_admin', 'hospital_admin', 'nhis_officer'];

/** GBridge General Hospital workspace, modelled on the hospital EHR sidebar. */
export const HOSPITAL_NAV: NavItem[] = [
	{ label: 'Overview', href: '/hospital', icon: LayoutDashboard },
	{ label: 'Appointments', href: '/hospital/appointments', icon: CalendarClock },
	{
		label: 'Out-patients (OPD)',
		icon: Stethoscope,
		badge: 'waiting',
		children: [
			{ label: 'Queue & Triage', href: '/hospital/opd' },
			{ label: 'Visit History', href: '/hospital/opd/history' }
		]
	},
	{
		label: 'In-patients (IPD)',
		icon: BedDouble,
		badge: 'admitted',
		children: [
			{ label: 'Bed Board', href: '/hospital/ipd' },
			{ label: 'Admissions', href: '/hospital/ipd/admissions' },
			{ label: 'Wards & Beds', href: '/hospital/ipd/wards', roles: H_ADMIN }
		]
	},
	{ label: 'Patients', href: '/hospital/patients', icon: Users },
	{ label: 'Lab Management', href: '/hospital/labs', icon: Microscope },
	{
		label: 'Pharmacy',
		icon: Pill,
		badge: 'rx',
		children: [
			{ label: 'Prescriptions', href: '/hospital/pharmacy/prescriptions' },
			{ label: 'Inventory', href: '/hospital/pharmacy/inventory' }
		]
	},
	{
		label: 'NHIS & Insurance',
		icon: ShieldPlus,
		badge: 'nhis',
		children: [
			{ label: 'Insurance Dashboard', href: '/hospital/nhis' },
			{ label: 'Enrolees & Eligibility', href: '/hospital/nhis/enrolees' },
			{ label: 'Pre-authorisations', href: '/hospital/nhis/preauth' },
			{ label: 'Claims', href: '/hospital/nhis/claims' },
			{ label: 'Capitation', href: '/hospital/nhis/capitation', roles: H_NHIS },
			{ label: 'HMOs & Plans', href: '/hospital/nhis/hmos' }
		]
	},
	{ label: 'Billing & Cashier', href: '/hospital/billing', icon: Receipt },
	{ label: 'e-Shift Roster', href: '/hospital/shifts', icon: Clock3 },
	{ label: 'Task Management', href: '/hospital/tasks', icon: ListChecks, badge: 'tasks' },
	{ label: 'Service Mgt (Tariff)', href: '/hospital/services', icon: Tags },
	{ label: 'Org Mgt (Staff)', href: '/hospital/staff', icon: Building2, roles: [...H_ADMIN] },
	{ label: 'Notifications', href: '/hospital/notifications', icon: Bell },
	{ label: 'Laboratory Workspace', href: '/lab', icon: FlaskConical, roles: ['super_admin'] }
];

export function homeFor(role: string) {
	if (HOSPITAL_ROLES.includes(role as Role)) return '/hospital';
	if (LAB_ROLES.includes(role as Role)) return '/lab';
	if (CLINIC_ROLES.includes(role as Role)) return '/clinic';
	return '/patient';
}
