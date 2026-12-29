/**
 * One emoji per idea, so the same thing looks the same on every screen.
 * `emojiFor` picks one from a label such as "Revenue this month".
 */
const RULES: [RegExp, string][] = [
	[/appointment|schedul|booking/i, '📅'],
	[/revenue|paid|payment|cash|income|outstanding|balance|₦/i, '💰'],
	[/discount|saving|offer|price/i, '🏷️'],
	[/fail|error|suspend|reject|lock/i, '⚠️'],
	[/await|pending|waiting|queue|to approve/i, '⏳'],
	[/certif|verified|complet|done|report|result/i, '📄'],
	[/claim|nhis|insur|hmo|enrol|capitation|pre-?auth/i, '🛡️'],
	[/prescri|drug|pharm|stock|inventory|medic/i, '💊'],
	[/bed|admi|in-?patient|ward|ipd/i, '🛏️'],
	[/visit|consult|opd|out-?patient|triage/i, '🩺'],
	[/clinic|partner|hospital|facilit/i, '🏥'],
	[/session|security|2fa|password|sign-?in/i, '🔐'],
	[/message|email|whatsapp|outbox/i, '✉️'],
	[/notification|alert/i, '🔔'],
	[/task/i, '✅'],
	[/shift|roster|duty|nurse/i, '🕒'],
	[/staff|user|account|role|doctor/i, '👥'],
	[/patient|people|enrolee/i, '🧑‍🤝‍🧑'],
	[/sample|collect|processing|in the lab|bench/i, '🧫'],
	[/test|lab|request|order/i, '🧪'],
	[/bill|invoice|receipt/i, '🧾'],
	[/audit|log|trail|activity/i, '📜'],
	[/setting|config/i, '⚙️']
];

export function emojiFor(text: string | undefined): string | undefined {
	if (!text) return undefined;
	return RULES.find(([re]) => re.test(text))?.[1];
}

/** Sidebar entries, by label. Labels repeat across workspaces on purpose. */
export const NAV_EMOJI: Record<string, string> = {
	Overview: '🏠',
	'Console Overview': '🏠',
	Appointments: '📅',
	'Test Requests': '🧪',
	'Results & Reports': '📄',
	Results: '📄',
	'Tests & Reports': '📄',
	Patients: '🧑‍🤝‍🧑',
	'Partner Clinics': '🏥',
	'Billing & Payments': '💳',
	'Invoices & Payments': '💳',
	Billing: '💳',
	'Test Catalog': '🧬',
	'Message Outbox': '✉️',
	Notifications: '🔔',
	'General Hospital': '🏨',
	'Admin Console': '🛡️',
	'Users & Roles': '👥',
	'Test Pricing': '💰',
	'Audit Trail': '📜',
	Automations: '⚙️',
	'System Settings': '⚙️',
	'Back to Lab': '🔬',
	'Doctors & Nurses': '👩‍⚕️',
	'Partner Discounts': '🏷️',
	'Clinic Profile': '🏢',
	'My Profile': '🙂',
	'Out-patients (OPD)': '🩺',
	'In-patients (IPD)': '🛏️',
	'Lab Management': '🔬',
	Pharmacy: '💊',
	'NHIS & Insurance': '🛡️',
	'Billing & Cashier': '🧾',
	'e-Shift Roster': '🕒',
	'Task Management': '✅',
	'Service Mgt (Tariff)': '🏷️',
	'Org Mgt (Staff)': '🏢',
	'Laboratory Workspace': '🔬'
};
