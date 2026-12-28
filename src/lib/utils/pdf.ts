import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import { age, date, dateTime } from './format.ts';

/* Text-safe currency (jsPDF core fonts lack the ₦ glyph). */
const ngn = (n: number) => `NGN ${n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const clean = (s: string | undefined | null) => (s ?? '').replace(/[–—]/g, '-').replace(/[≤]/g, '<=').replace(/[≥]/g, '>=').replace(/[×]/g, 'x').replace(/[¹²³⁹⁰]/g, (c) => ({ '¹': '1', '²': '2', '³': '3', '⁹': '9', '⁰': '0' })[c] ?? c).replace(/[β]/g, 'b').replace(/[µ]/g, 'u');

type Lab = { name: string; tagline: string; address: string; phone: string; email: string; mlscnLicense: string };

function letterhead(doc: jsPDF, lab: Lab, title: string) {
	const w = doc.internal.pageSize.getWidth();
	doc.setFillColor(13, 33, 82);
	doc.rect(0, 0, w, 30, 'F');
	doc.setFillColor(29, 151, 212);
	doc.rect(0, 30, w, 1.6, 'F');
	doc.setFillColor(249, 115, 22);
	doc.rect(w - 50, 30, 50, 1.6, 'F');
	doc.setTextColor(255, 255, 255);
	doc.setFont('helvetica', 'bold');
	doc.setFontSize(16);
	doc.text(clean(lab.name), 14, 13);
	doc.setFont('helvetica', 'normal');
	doc.setFontSize(8.5);
	doc.text(clean(lab.tagline), 14, 19);
	doc.text(clean(`${lab.address}  |  ${lab.phone}  |  ${lab.email}`), 14, 24.5);
	doc.setFont('helvetica', 'bold');
	doc.setFontSize(11);
	doc.text(title, w - 14, 13, { align: 'right' });
	doc.setFont('helvetica', 'normal');
	doc.setFontSize(8);
	doc.text(clean(`Licence: ${lab.mlscnLicense}`), w - 14, 19, { align: 'right' });
	doc.setTextColor(30, 41, 59);
}

function infoGrid(doc: jsPDF, y: number, rows: [string, string][][]) {
	const w = doc.internal.pageSize.getWidth();
	const colW = (w - 28) / rows[0].length;
	doc.setDrawColor(226, 232, 240);
	doc.setFillColor(248, 250, 252);
	doc.roundedRect(14, y, w - 28, rows.length * 11 + 4, 2, 2, 'FD');
	rows.forEach((row, r) =>
		row.forEach(([k, v], c) => {
			const x = 18 + c * colW;
			const yy = y + 7 + r * 11;
			doc.setFontSize(7);
			doc.setTextColor(100, 116, 139);
			doc.text(k.toUpperCase(), x, yy);
			doc.setFontSize(9);
			doc.setTextColor(15, 23, 42);
			doc.setFont('helvetica', 'bold');
			doc.text(clean(v || '-').slice(0, 42), x, yy + 4.5);
			doc.setFont('helvetica', 'normal');
		})
	);
	return y + rows.length * 11 + 10;
}

function footer(doc: jsPDF, text: string) {
	const pages = doc.getNumberOfPages();
	const w = doc.internal.pageSize.getWidth();
	const h = doc.internal.pageSize.getHeight();
	for (let i = 1; i <= pages; i++) {
		doc.setPage(i);
		doc.setFontSize(7);
		doc.setTextColor(148, 163, 184);
		doc.text(clean(text), 14, h - 8);
		doc.text(`Page ${i} of ${pages}`, w - 14, h - 8, { align: 'right' });
	}
}

/* ------------------------------------------------------------------ */

export type ReportData = {
	report: { reportNo: string; verificationCode: string; summary?: string; certifiedAt: number; certifiedBy: { name: string; title: string; council?: string; licenseNo: string } };
	lab: Lab;
	order: { orderNo: string; practitioner?: { fullName: string; role: string; licenseNo: string; council?: string }; referringFacility?: string; clinicalNotes?: string; provisionalDiagnosis?: string; sampleId?: string; sampleCollectedAt?: number; requestedAt: number; items: { testId: string; code: string; name: string }[] };
	patient: { name: string; patientNo: string; gender: string; dob: string; phone: string };
	clinic: { name: string; code: string } | null;
	results: { testId: string; testName: string; values: { name: string; value: string; unit?: string; ref?: string; flag?: string }[]; narrative?: string; comment?: string; enteredBy: string }[];
	tests: { _id: string; department: string; sampleType: string; reportStyle: string }[];
};

export async function reportPdf(data: ReportData, origin = location.origin) {
	const doc = new jsPDF({ unit: 'mm', format: 'a4' });
	const w = doc.internal.pageSize.getWidth();
	letterhead(doc, data.lab, 'CERTIFIED LABORATORY REPORT');
	let y = 38;
	y = infoGrid(doc, y, [
		[['Patient', data.patient.name], ['Patient ID', data.patient.patientNo], ['Sex / Age', `${data.patient.gender} / ${age(data.patient.dob)}`], ['Report No.', data.report.reportNo]],
		[['Referred by', data.clinic?.name ?? data.order.referringFacility ?? 'Walk-in'], ['Requesting clinician', data.order.practitioner?.fullName ?? 'GBridge clinician'], ['Request No.', data.order.orderNo], ['Sample ID', data.order.sampleId ?? '-']],
		[['Collected', dateTime(data.order.sampleCollectedAt)], ['Reported', dateTime(data.report.certifiedAt)], ['Clinical diagnosis', data.order.provisionalDiagnosis ?? '-'], ['Verify code', data.report.verificationCode]]
	]);

	for (const item of data.order.items) {
		const res = data.results.find((r) => r.testId === item.testId);
		const test = data.tests.find((t) => t._id === item.testId);
		if (y > 250) {
			doc.addPage();
			y = 18;
		}
		doc.setFillColor(236, 248, 254);
		doc.rect(14, y, w - 28, 8, 'F');
		doc.setFont('helvetica', 'bold');
		doc.setFontSize(10);
		doc.setTextColor(13, 33, 82);
		doc.text(clean(`${item.name} (${item.code})`), 17, y + 5.5);
		doc.setFont('helvetica', 'normal');
		doc.setFontSize(7.5);
		doc.setTextColor(100, 116, 139);
		doc.text(clean(`${test?.department ?? ''} · ${test?.sampleType ?? ''}`), w - 17, y + 5.5, { align: 'right' });
		y += 10;
		if (!res) {
			doc.setFontSize(9);
			doc.text('Result pending.', 17, y + 4);
			y += 10;
			continue;
		}
		if (res.values.length) {
			autoTable(doc, {
				startY: y,
				margin: { left: 14, right: 14 },
				head: [['Parameter', 'Result', 'Flag', 'Unit', 'Reference range']],
				body: res.values.map((v) => [clean(v.name), clean(v.value), v.flag && v.flag !== 'N' ? v.flag : '', clean(v.unit), clean(v.ref)]),
				styles: { fontSize: 8.5, cellPadding: 1.8, textColor: [30, 41, 59] },
				headStyles: { fillColor: [255, 255, 255], textColor: [100, 116, 139], fontStyle: 'bold', lineWidth: { bottom: 0.3 }, lineColor: [203, 213, 225] },
				alternateRowStyles: { fillColor: [250, 251, 253] },
				columnStyles: { 1: { fontStyle: 'bold' }, 2: { textColor: [225, 29, 72], fontStyle: 'bold' } },
				didParseCell: (h) => {
					if (h.section === 'body' && h.column.index === 1) {
						const flag = res.values[h.row.index]?.flag;
						if (flag && flag !== 'N') h.cell.styles.textColor = [225, 29, 72];
					}
				}
			});
			y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 3;
		}
		if (res.narrative) {
			doc.setFontSize(9);
			doc.setTextColor(30, 41, 59);
			const lines = doc.splitTextToSize(clean(res.narrative), w - 34);
			doc.text(lines, 17, y + 4);
			y += lines.length * 4.2 + 4;
		}
		if (res.comment) {
			doc.setFontSize(8.5);
			doc.setTextColor(71, 85, 105);
			const lines = doc.splitTextToSize(clean(`Comment: ${res.comment}`), w - 34);
			doc.text(lines, 17, y + 3);
			y += lines.length * 4 + 3;
		}
		y += 4;
	}

	if (data.report.summary) {
		if (y > 245) {
			doc.addPage();
			y = 18;
		}
		doc.setFont('helvetica', 'bold');
		doc.setFontSize(9.5);
		doc.setTextColor(13, 33, 82);
		doc.text('Interpretation / Summary', 14, y + 4);
		doc.setFont('helvetica', 'normal');
		doc.setFontSize(9);
		doc.setTextColor(30, 41, 59);
		const lines = doc.splitTextToSize(clean(data.report.summary), w - 28);
		doc.text(lines, 14, y + 9);
		y += lines.length * 4.2 + 12;
	}

	// Certification block with QR verification
	if (y > 240) {
		doc.addPage();
		y = 18;
	}
	const verifyUrl = `${origin}/r/${data.report.verificationCode}`;
	const qr = await QRCode.toDataURL(verifyUrl, { margin: 0, width: 220, color: { dark: '#0d2152' } });
	doc.setDrawColor(203, 213, 225);
	doc.roundedRect(14, y, w - 28, 34, 2, 2);
	doc.addImage(qr, 'PNG', w - 44, y + 3, 28, 28);
	doc.setFontSize(7.5);
	doc.setTextColor(100, 116, 139);
	doc.text('CERTIFIED BY', 18, y + 7);
	doc.setFont('helvetica', 'bold');
	doc.setFontSize(11);
	doc.setTextColor(15, 23, 42);
	doc.text(clean(data.report.certifiedBy.name), 18, y + 13);
	doc.setFont('helvetica', 'normal');
	doc.setFontSize(8.5);
	doc.text(clean(data.report.certifiedBy.title), 18, y + 18);
	doc.text(clean(`${data.report.certifiedBy.council ?? 'Licence'}: ${data.report.certifiedBy.licenseNo}`), 18, y + 23);
	doc.text(`Electronically certified ${dateTime(data.report.certifiedAt)}`, 18, y + 28);
	doc.setTextColor(29, 151, 212);
	doc.text(clean(`Verify: ${verifyUrl}`), w - 48, y + 30, { align: 'right' });

	footer(doc, `${data.lab.name} · ${data.report.reportNo} · Confidential medical report. Results relate only to the specimen received.`);
	doc.save(`${data.report.reportNo}_${data.patient.name.replace(/\s+/g, '_')}.pdf`);
}

/* ------------------------------------------------------------------ */

export type InvoiceData = {
	invoiceNo: string;
	status: string;
	billTo: string;
	subtotal: number;
	discount: number;
	total: number;
	amountPaid: number;
	dueDate: string;
	issuedAt: number;
	orderNo: string;
	patientName: string;
	patientNo: string;
	clinicName?: string;
	items: { code: string; name: string; price: number; discountAmount: number; net: number }[];
	orderDiscountAmount: number;
	lab: Lab;
	bank: { bankName: string; accountName: string; accountNumber: string };
};

export function invoicePdf(inv: InvoiceData, payUrl?: string) {
	const doc = new jsPDF({ unit: 'mm', format: 'a4' });
	const w = doc.internal.pageSize.getWidth();
	letterhead(doc, inv.lab, 'INVOICE');
	let y = infoGrid(doc, 38, [
		[['Invoice No.', inv.invoiceNo], ['Issued', date(inv.issuedAt)], ['Due', date(inv.dueDate)], ['Status', inv.status.toUpperCase()]],
		[['Patient', inv.patientName], ['Patient ID', inv.patientNo], ['Request', inv.orderNo], ['Bill to', inv.billTo === 'clinic' ? inv.clinicName ?? 'Clinic' : 'Patient']]
	]);
	autoTable(doc, {
		startY: y,
		margin: { left: 14, right: 14 },
		head: [['Code', 'Test', 'Price', 'Partner discount', 'Amount']],
		body: inv.items.map((i) => [i.code, clean(i.name), ngn(i.price), i.discountAmount ? `- ${ngn(i.discountAmount)}` : '-', ngn(i.net)]),
		styles: { fontSize: 9, cellPadding: 2.2 },
		headStyles: { fillColor: [13, 33, 82] },
		columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right', textColor: [5, 150, 105] }, 4: { halign: 'right', fontStyle: 'bold' } }
	});
	y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
	const line = (k: string, v: string, bold = false) => {
		doc.setFont('helvetica', bold ? 'bold' : 'normal');
		doc.setFontSize(bold ? 11 : 9.5);
		doc.text(k, w - 80, y);
		doc.text(v, w - 14, y, { align: 'right' });
		y += bold ? 7 : 5.5;
	};
	line('Subtotal', ngn(inv.subtotal));
	if (inv.orderDiscountAmount) line('Combined-tests discount', `- ${ngn(inv.orderDiscountAmount)}`);
	line('Total discount', `- ${ngn(inv.discount)}`);
	line('Total payable', ngn(inv.total), true);
	line('Amount paid', ngn(inv.amountPaid));
	line('Balance due', ngn(Math.max(0, inv.total - inv.amountPaid)), true);
	y += 4;
	doc.setFont('helvetica', 'normal');
	doc.setFontSize(9);
	doc.setTextColor(71, 85, 105);
	doc.text(clean(`Bank transfer: ${inv.bank.bankName} · ${inv.bank.accountName} · ${inv.bank.accountNumber} (use ${inv.invoiceNo} as narration)`), 14, y);
	if (payUrl) {
		doc.setTextColor(29, 151, 212);
		doc.text(`Pay online: ${payUrl}`, 14, y + 6);
	}
	footer(doc, `${inv.lab.name} · ${inv.invoiceNo} · Thank you for choosing GBridge.`);
	doc.save(`${inv.invoiceNo}.pdf`);
}
