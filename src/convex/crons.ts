import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

/**
 * Fixed schedules for the GBridge workflow manager (src/convex/workflows.ts).
 * Every run is recorded in `workflowRuns` and shown on Admin → Automations,
 * where an administrator can also start any workflow immediately.
 */
const crons = cronJobs();

crons.hourly('reminders and delivery', { minuteUTC: 5 }, internal.workflows.scheduled, { workflow: 'hourly_care' });

// 05:00 UTC is 06:00 in Lagos (WAT, UTC+1, no daylight saving).
crons.daily('daily operations', { hourUTC: 5, minuteUTC: 0 }, internal.workflows.scheduled, { workflow: 'daily_operations' });

export default crons;
