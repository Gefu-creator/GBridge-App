/** Visible FAQ answers. The same text feeds the on-page accordion and the FAQPage JSON-LD, so they can never disagree. */
export type Faq = { q: string; a: string };

export const HOME_FAQ: Faq[] = [
	{
		q: 'What is GBridge Diagnostic Centers?',
		a: 'GBridge Diagnostic Centers is a Nigerian diagnostic laboratory that works with partner clinics and walk-in patients. Tests are requested online, samples are processed on a laboratory management system, and a licensed scientist or pathologist certifies every report before it is released.'
	},
	{
		q: 'How do I receive my test results?',
		a: 'Certified results are delivered to your patient dashboard, by WhatsApp and by email, and as a PDF you can download. The referring clinic also sees the result in its own dashboard.'
	},
	{
		q: 'How can I check that a GBridge report is genuine?',
		a: 'Every report PDF carries a QR code and a verification code. Enter the code on the Verify page, or scan the QR, to confirm the report is genuine and unaltered. Employers, embassies and doctors can do this without an account.'
	},
	{
		q: 'How much do tests cost?',
		a: 'GBridge publishes standard walk-in prices in naira on the test catalog page. When a test has an offer, the discounted price is shown next to the original price. Partner clinics receive negotiated discounts that are applied automatically to each referral.'
	},
	{
		q: 'How can I pay for a test?',
		a: 'You can pay with the payment link sent with your invoice, in the app, by card, by bank transfer or at the centre by POS.'
	},
	{
		q: 'Can I book an appointment for a sample collection, scan or consultation?',
		a: 'Yes. Sign in to your patient dashboard and choose Appointments to request a sample collection, scan, consultation or result review. The laboratory approves the time or proposes another one, and both sides are notified. The laboratory can also schedule you, and you approve from your dashboard.'
	},
	{
		q: 'How does a clinic become a GBridge partner?',
		a: 'Clinics and hospitals apply on the Partner page. After approval, the clinic gets its own dashboard to send test requests, follow progress, receive certified results and see its negotiated discounts.'
	},
	{
		q: 'How is patient data protected?',
		a: 'GBridge handles personal health data in line with the Nigeria Data Protection Act 2023. Staff accounts that can see or approve sensitive records require two-step sign-in, access is limited by role, and sensitive actions are written to an audit trail.'
	}
];

export const TESTS_FAQ: Faq[] = [
	{
		q: 'Are the prices on this page the prices I pay?',
		a: 'Yes. The page shows the current walk-in price in naira for every active test. If a test is on offer, you see the original price struck through and the lower price you pay. Prices update as soon as the laboratory changes them.'
	},
	{
		q: 'Do partner clinics pay less?',
		a: 'Partner clinics receive negotiated discounts that are applied automatically on each referral. When a clinic discount and a public offer both apply to a test, the patient gets whichever saves more; the two are not added together.'
	},
	{
		q: 'How long do results take?',
		a: 'Each test lists its own turnaround time, from a few hours to a few days depending on the test. Results are released once a licensed scientist or pathologist has certified them.'
	},
	{
		q: 'Do I need to prepare before a test?',
		a: 'Some tests need preparation such as fasting. Where a test has preparation notes, they are shown on its card.'
	}
];

export const PARTNER_FAQ: Faq[] = [
	{
		q: 'Who can become a GBridge partner?',
		a: 'Clinics and hospitals that want to refer patients for laboratory tests and receive certified results back in a dashboard.'
	},
	{
		q: 'What does a partner clinic get?',
		a: 'A dashboard to send test requests, follow each sample, see certified results, view invoices and use negotiated discounts. Results can also reach the patient by WhatsApp and email.'
	},
	{
		q: 'What happens after I apply?',
		a: 'The GBridge team reviews the application and contacts the clinic. Once approved, the clinic receives its sign-in details.'
	}
];
