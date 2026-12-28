import { ConvexError, v } from 'convex/values';
import { mutation, query, type MutationCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { H_ADMIN, H_CLINICAL, H_PHARMACY, H_PRESCRIBERS } from '../lib/hospital';
import { audit, ids, notifyLab, requireHospital, type Viewer } from '../lib/server';
import { addToBill, assertPayer, patientBrief } from '../lib/hospitalServer';
import { payerV } from '../schema';

const DAY = 86_400_000;
const isoIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

async function move(ctx: MutationCtx, drug: Doc<'drugs'>, type: Doc<'stockMovements'>['type'], quantity: number, by: Viewer, note?: string, ref?: string) {
	const balance = drug.quantity + quantity;
	if (balance < 0) throw new ConvexError(`Only ${drug.quantity} ${drug.unit.toLowerCase()} of ${drug.name} left in stock.`);
	await ctx.db.patch(drug._id, { quantity: balance, ...(type === 'restock' ? { lastRestockAt: Date.now() } : {}) });
	await ctx.db.insert('stockMovements', { drugId: drug._id, type, quantity, balance, note, ref, byName: by.name });
	if (balance <= drug.reorderLevel && drug.quantity > drug.reorderLevel)
		await notifyLab(ctx, { title: 'Low stock', body: `${drug.name} is down to ${balance} ${drug.unit.toLowerCase()} (reorder level ${drug.reorderLevel}).`, kind: 'stock', link: '/hospital/pharmacy/inventory' }, ['hospital_admin', 'pharmacist']);
	return balance;
}

/* ------------------------------------------------------------------ */
/* Inventory                                                           */
/* ------------------------------------------------------------------ */

export const inventory = query({
	args: { token: v.string(), includeInactive: v.optional(v.boolean()) },
	handler: async (ctx, { token, includeInactive }) => {
		await requireHospital(ctx, token);
		const drugs = (await ctx.db.query('drugs').collect()).filter((d) => includeInactive || d.active).sort((a, b) => a.name.localeCompare(b.name));
		const soon = isoIn(90);
		const today = isoIn(0);
		const pending = await ctx.db.query('stockRequests').withIndex('by_status', (q) => q.eq('status', 'pending')).collect();
		return {
			drugs: drugs.map((d) => ({ ...d, low: d.quantity <= d.reorderLevel, expired: !!d.expiryDate && d.expiryDate < today, expiringSoon: !!d.expiryDate && d.expiryDate >= today && d.expiryDate <= soon })),
			summary: {
				stockValue: drugs.reduce((s, d) => s + d.quantity * d.unitPrice, 0),
				stockCost: drugs.reduce((s, d) => s + d.quantity * d.costPrice, 0),
				lowStock: drugs.filter((d) => d.quantity <= d.reorderLevel).length,
				expiringSoon: drugs.filter((d) => d.expiryDate && d.expiryDate <= soon).length,
				pendingRequests: pending.length
			}
		};
	}
});

const drugFields = {
	name: v.string(),
	genericName: v.optional(v.string()),
	category: v.string(),
	kind: v.union(v.literal('medication'), v.literal('supply')),
	form: v.string(),
	unit: v.string(),
	unitPrice: v.number(),
	costPrice: v.number(),
	reorderLevel: v.number(),
	location: v.string(),
	batchNo: v.optional(v.string()),
	expiryDate: v.optional(v.string()),
	nhisCovered: v.boolean()
};

export const saveDrug = mutation({
	args: { token: v.string(), id: v.optional(v.id('drugs')), openingStock: v.optional(v.number()), active: v.optional(v.boolean()), ...drugFields },
	handler: async (ctx, { token, id, openingStock, active, ...d }) => {
		const viewer = await requireHospital(ctx, token, H_PHARMACY);
		if (!d.name.trim()) throw new ConvexError('Enter the item name.');
		if (d.unitPrice < 0 || d.costPrice < 0) throw new ConvexError('Prices cannot be negative.');
		if (id) {
			await ctx.db.patch(id, { ...d, active: active ?? true });
			await audit(ctx, viewer, 'update_drug', 'drugs', id, d.name);
			return id;
		}
		const code = `#${d.kind === 'medication' ? 'D' : 'S'}${String(Date.now()).slice(-6)}`;
		const newId = await ctx.db.insert('drugs', { ...d, code, quantity: 0, active: true });
		if (openingStock && openingStock > 0) await move(ctx, (await ctx.db.get(newId))!, 'restock', openingStock, viewer, 'Opening stock');
		await audit(ctx, viewer, 'create_drug', 'drugs', newId, d.name);
		return newId;
	}
});

export const restock = mutation({
	args: { token: v.string(), id: v.id('drugs'), quantity: v.number(), batchNo: v.optional(v.string()), expiryDate: v.optional(v.string()), costPrice: v.optional(v.number()), supplier: v.optional(v.string()) },
	handler: async (ctx, { token, id, quantity, batchNo, expiryDate, costPrice, supplier }) => {
		const viewer = await requireHospital(ctx, token, H_PHARMACY);
		if (!(quantity > 0)) throw new ConvexError('Enter how many units were received.');
		const drug = await ctx.db.get(id);
		if (!drug) throw new ConvexError('Item not found.');
		await ctx.db.patch(id, { batchNo: batchNo || drug.batchNo, expiryDate: expiryDate || drug.expiryDate, costPrice: costPrice ?? drug.costPrice });
		await move(ctx, (await ctx.db.get(id))!, 'restock', quantity, viewer, supplier ? `From ${supplier}` : 'Restock', batchNo);
	}
});

export const adjust = mutation({
	args: { token: v.string(), id: v.id('drugs'), quantity: v.number(), type: v.union(v.literal('adjustment'), v.literal('expired'), v.literal('transfer')), note: v.string(), department: v.optional(v.string()) },
	handler: async (ctx, { token, id, quantity, type, note, department }) => {
		const viewer = await requireHospital(ctx, token, H_PHARMACY);
		const drug = await ctx.db.get(id);
		if (!drug) throw new ConvexError('Item not found.');
		if (!note.trim()) throw new ConvexError('Give a reason for the stock change.');
		if (type === 'transfer' && !department) throw new ConvexError('Choose the department receiving the stock.');
		const signed = type === 'adjustment' ? quantity : -Math.abs(quantity);
		await move(ctx, drug, type, signed, viewer, type === 'transfer' ? `To ${department}: ${note}` : note, department);
		await audit(ctx, viewer, `stock_${type}`, 'drugs', id, `${signed} · ${note}`);
	}
});

export const movements = query({
	args: { token: v.string(), drugId: v.optional(v.id('drugs')), type: v.optional(v.string()) },
	handler: async (ctx, { token, drugId, type }) => {
		await requireHospital(ctx, token);
		let rows = drugId
			? await ctx.db.query('stockMovements').withIndex('by_drug', (q) => q.eq('drugId', drugId)).order('desc').take(100)
			: await ctx.db.query('stockMovements').order('desc').take(300);
		if (type) rows = rows.filter((r) => r.type === type);
		const names = new Map<Id<'drugs'>, string>();
		for (const r of rows) if (!names.has(r.drugId)) names.set(r.drugId, (await ctx.db.get(r.drugId))?.name ?? '—');
		return rows.map((r) => ({ ...r, drugName: names.get(r.drugId)! }));
	}
});

/** Stock issued to each department (from transfers), for the Department Stocks tab. */
export const departmentStock = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireHospital(ctx, token);
		const rows = (await ctx.db.query('stockMovements').order('desc').take(1000)).filter((r) => r.type === 'transfer' && r.ref);
		const map = new Map<string, { department: string; drugId: Id<'drugs'>; drugName: string; unit: string; quantity: number; last: number }>();
		for (const r of rows) {
			const key = `${r.ref}|${r.drugId}`;
			const cur = map.get(key);
			if (cur) cur.quantity += -r.quantity;
			else {
				const d = await ctx.db.get(r.drugId);
				map.set(key, { department: r.ref!, drugId: r.drugId, drugName: d?.name ?? '—', unit: d?.unit ?? '', quantity: -r.quantity, last: r._creationTime });
			}
		}
		return [...map.values()].sort((a, b) => a.department.localeCompare(b.department) || a.drugName.localeCompare(b.drugName));
	}
});

export const stockRequests = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireHospital(ctx, token);
		return ctx.db.query('stockRequests').order('desc').take(200);
	}
});

export const requestStock = mutation({
	args: { token: v.string(), department: v.string(), items: v.array(v.object({ drugId: v.id('drugs'), quantity: v.number() })), note: v.optional(v.string()) },
	handler: async (ctx, { token, department, items, note }) => {
		const viewer = await requireHospital(ctx, token);
		const clean = items.filter((i) => i.quantity > 0);
		if (!clean.length) throw new ConvexError('Add at least one item with a quantity.');
		const lines = [];
		for (const i of clean) {
			const d = await ctx.db.get(i.drugId);
			if (!d) throw new ConvexError('An item on the request no longer exists.');
			lines.push({ drugId: d._id, name: d.name, quantity: i.quantity });
		}
		const requestNo = await ids.seq(ctx, 'SRQ', 'stock_request', 5);
		await ctx.db.insert('stockRequests', { requestNo, department, items: lines, status: 'pending', note, requestedByName: viewer.name });
		await notifyLab(ctx, { title: 'Stock request', body: `${requestNo} from ${department} · ${lines.length} item(s)`, kind: 'stock', link: '/hospital/pharmacy/inventory?tab=requests' }, ['pharmacist', 'hospital_admin']);
		return requestNo;
	}
});

export const decideStockRequest = mutation({
	args: { token: v.string(), id: v.id('stockRequests'), approve: v.boolean() },
	handler: async (ctx, { token, id, approve }) => {
		const viewer = await requireHospital(ctx, token, H_PHARMACY);
		const r = await ctx.db.get(id);
		if (!r || r.status !== 'pending') throw new ConvexError('This request has already been handled.');
		if (approve)
			for (const i of r.items) {
				const d = await ctx.db.get(i.drugId);
				if (d) await move(ctx, d, 'transfer', -i.quantity, viewer, `To ${r.department} (${r.requestNo})`, r.department);
			}
		await ctx.db.patch(id, { status: approve ? 'fulfilled' : 'rejected', decidedByName: viewer.name, decidedAt: Date.now() });
		await audit(ctx, viewer, approve ? 'fulfil_stock_request' : 'reject_stock_request', 'stockRequests', id, r.requestNo);
	}
});

/* ------------------------------------------------------------------ */
/* Prescriptions                                                       */
/* ------------------------------------------------------------------ */

export const prescriptions = query({
	args: { token: v.string(), status: v.optional(v.string()) },
	handler: async (ctx, { token, status }) => {
		await requireHospital(ctx, token);
		const rows = status
			? await ctx.db.query('prescriptions').withIndex('by_status', (q) => q.eq('status', status as 'pending')).order('desc').collect()
			: await ctx.db.query('prescriptions').order('desc').take(300);
		return Promise.all(rows.map(async (r) => ({ ...r, ...(await patientBrief(ctx, r.patientId)) })));
	}
});

export const prescription = query({
	args: { token: v.string(), id: v.id('prescriptions') },
	handler: async (ctx, { token, id }) => {
		await requireHospital(ctx, token);
		const rx = await ctx.db.get(id);
		if (!rx) throw new ConvexError('Prescription not found.');
		const stock = await Promise.all(rx.items.map(async (i) => (i.drugId ? ((await ctx.db.get(i.drugId))?.quantity ?? 0) : null)));
		const patient = await ctx.db.get(rx.patientId);
		return { ...rx, stock, ...(await patientBrief(ctx, rx.patientId)), allergies: patient?.allergies };
	}
});

export const prescribe = mutation({
	args: {
		token: v.string(),
		patientId: v.id('patients'),
		visitId: v.optional(v.id('visits')),
		admissionId: v.optional(v.id('admissions')),
		items: v.array(v.object({ drugId: v.optional(v.id('drugs')), name: v.optional(v.string()), dosage: v.string(), frequency: v.string(), route: v.string(), days: v.number(), quantity: v.number() })),
		notes: v.optional(v.string()),
		payer: v.optional(payerV),
		enrolmentId: v.optional(v.id('enrolments'))
	},
	handler: async (ctx, args) => {
		const viewer = await requireHospital(ctx, args.token, H_PRESCRIBERS);
		if (!args.items.length) throw new ConvexError('Add at least one medication.');
		// Payer comes from the visit/admission when there is one.
		const parent = args.admissionId ? await ctx.db.get(args.admissionId) : args.visitId ? await ctx.db.get(args.visitId) : null;
		const payer = parent?.payer ?? args.payer ?? 'self';
		const enrolmentId = parent ? parent.enrolmentId : args.enrolmentId;
		if (!parent) await assertPayer(ctx, payer, enrolmentId, args.patientId);
		const items = [];
		for (const [n, i] of args.items.entries()) {
			if (!i.dosage.trim() || !i.frequency || !i.route) throw new ConvexError(`Complete the dosage, frequency and route for medication ${n + 1}.`);
			if (!(i.days > 0) || !(i.quantity > 0)) throw new ConvexError(`Enter the number of days and quantity for medication ${n + 1}.`);
			const d = i.drugId ? await ctx.db.get(i.drugId) : null;
			if (i.drugId && !d) throw new ConvexError(`Medication ${n + 1} is no longer in the formulary.`);
			if (!d && !i.name?.trim()) throw new ConvexError(`Select medication ${n + 1}.`);
			items.push({ drugId: d?._id, name: d?.name ?? i.name!.trim(), dosage: i.dosage.trim(), frequency: i.frequency, route: i.route, days: i.days, quantity: Math.ceil(i.quantity), unitPrice: d?.unitPrice ?? 0 });
		}
		const rxNo = await ids.seq(ctx, 'RX', 'prescription');
		const id = await ctx.db.insert('prescriptions', {
			rxNo,
			patientId: args.patientId,
			visitId: args.visitId,
			admissionId: args.admissionId,
			prescriberId: viewer._id,
			prescriberName: viewer.name,
			items,
			notes: args.notes,
			payer,
			enrolmentId,
			total: items.reduce((s, i) => s + i.quantity * i.unitPrice, 0),
			status: 'pending'
		});
		await notifyLab(ctx, { title: 'New prescription', body: `${rxNo} · ${items.length} item(s) · by ${viewer.name}`, kind: 'rx', link: `/hospital/pharmacy/prescriptions?rx=${id}` }, ['pharmacist']);
		await audit(ctx, viewer, 'prescribe', 'prescriptions', id, rxNo);
		return { id, rxNo };
	}
});

export const dispense = mutation({
	args: { token: v.string(), id: v.id('prescriptions'), quantities: v.array(v.number()) },
	handler: async (ctx, { token, id, quantities }) => {
		const viewer = await requireHospital(ctx, token, H_PHARMACY);
		const rx = await ctx.db.get(id);
		if (!rx || !['pending', 'partially_dispensed'].includes(rx.status)) throw new ConvexError('This prescription cannot be dispensed.');
		const lines = [];
		const items = [...rx.items];
		for (const [n, item] of items.entries()) {
			const qty = Math.max(0, Math.floor(quantities[n] ?? 0));
			const remaining = item.quantity - (item.dispensed ?? 0);
			if (!qty) continue;
			if (qty > remaining) throw new ConvexError(`Only ${remaining} of ${item.name} remain to dispense.`);
			if (item.drugId) {
				const drug = await ctx.db.get(item.drugId);
				if (!drug) throw new ConvexError(`${item.name} is no longer stocked.`);
				if (drug.expiryDate && drug.expiryDate < isoIn(0)) throw new ConvexError(`The batch of ${drug.name} in stock has expired. Restock before dispensing.`);
				await move(ctx, drug, 'dispense', -qty, viewer, `Rx ${rx.rxNo}`, rx.rxNo);
				lines.push({ description: `${drug.name} × ${qty}`, category: 'drugs' as const, quantity: qty, unitPrice: drug.unitPrice, ref: rx.rxNo });
			}
			items[n] = { ...item, dispensed: (item.dispensed ?? 0) + qty };
		}
		if (!lines.length && items.every((i, n) => !(quantities[n] > 0))) throw new ConvexError('Enter a quantity to dispense.');
		const done = items.every((i) => (i.dispensed ?? 0) >= i.quantity || !i.drugId);
		await ctx.db.patch(id, { items, status: done ? 'dispensed' : 'partially_dispensed', dispensedAt: Date.now(), dispensedByName: viewer.name });
		await addToBill(ctx, { patientId: rx.patientId, visitId: rx.visitId, admissionId: rx.admissionId, payer: rx.payer, enrolmentId: rx.enrolmentId }, lines);
		await audit(ctx, viewer, 'dispense', 'prescriptions', id, rx.rxNo);
	}
});

export const cancelPrescription = mutation({
	args: { token: v.string(), id: v.id('prescriptions') },
	handler: async (ctx, { token, id }) => {
		const viewer = await requireHospital(ctx, token, [...H_PRESCRIBERS, ...H_PHARMACY]);
		const rx = await ctx.db.get(id);
		if (!rx || rx.status !== 'pending') throw new ConvexError('Only prescriptions not yet dispensed can be cancelled.');
		await ctx.db.patch(id, { status: 'cancelled' });
		await audit(ctx, viewer, 'cancel_prescription', 'prescriptions', id, rx.rxNo);
	}
});

/** Formulary search for prescription forms. */
export const formulary = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		await requireHospital(ctx, token, [...H_CLINICAL, ...H_PHARMACY, ...H_ADMIN]);
		return (await ctx.db.query('drugs').collect())
			.filter((d) => d.active && d.kind === 'medication')
			.map((d) => ({ _id: d._id, name: d.name, genericName: d.genericName, form: d.form, unit: d.unit, unitPrice: d.unitPrice, quantity: d.quantity, nhisCovered: d.nhisCovered, category: d.category }))
			.sort((a, b) => a.name.localeCompare(b.name));
	}
});
