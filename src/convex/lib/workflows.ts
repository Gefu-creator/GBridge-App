/** Workflow and step definitions, shared by the Convex functions and the admin screen. */
export const STEPS = {
	appointment_reminders: { label: 'Appointment reminders', description: 'Reminds patients (in-app, and by email/WhatsApp if they agreed) about confirmed lab appointments in the next 24 hours. Each appointment is reminded once.' },
	expire_requests: { label: 'Expire unapproved requests', description: 'Cancels appointment requests whose time passed before anyone approved them, and tells both sides.' },
	retry_messages: { label: 'Retry stuck messages', description: 'Re-sends emails and WhatsApp messages that have been queued for more than 10 minutes.' },
	expire_offers: { label: 'Remove expired offers', description: 'Clears public test discounts whose last day has passed, so the price list stays accurate.' },
	overdue_invoices: { label: 'Overdue invoice digest', description: 'Counts unpaid invoices past their due date and sends one summary to lab management and accounts.' },
	appointment_followup: { label: 'Appointments needing an outcome', description: 'Tells the front desk about confirmed appointments from yesterday or earlier that were never marked completed or no-show.' },
	refresh_figures: { label: 'Refresh dashboard figures', description: 'Recalculates lifetime revenue, top tests and partner-clinic totals for the lab overview, so dashboards never re-read every request while people work.' },
	cleanup_auth: { label: 'Security clean-up', description: 'Deletes expired sessions, used or expired password-reset links and sign-in challenges, stale lockout counters and workflow history older than 90 days.' }
} as const;
export type StepName = keyof typeof STEPS;

export const WORKFLOWS = {
	hourly_care: {
		label: 'Reminders & delivery',
		schedule: 'Every hour',
		description: 'Keeps patients informed and messages flowing.',
		steps: ['appointment_reminders', 'expire_requests', 'retry_messages']
	},
	daily_operations: {
		label: 'Daily operations',
		schedule: 'Every day at 06:00 (Lagos)',
		description: 'Morning housekeeping for the price list, billing, the front desk, dashboards and security.',
		steps: ['expire_offers', 'overdue_invoices', 'appointment_followup', 'refresh_figures', 'cleanup_auth']
	}
} as const satisfies Record<string, { label: string; schedule: string; description: string; steps: readonly StepName[] }>;
export type WorkflowName = keyof typeof WORKFLOWS;
