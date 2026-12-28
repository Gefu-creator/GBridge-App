import { ConvexError } from 'convex/values';
import type { MutationCtx } from '../_generated/server';
import type { Id } from '../_generated/dataModel';
import type { Role } from './constants';
import { hashPassword, randomToken, tempPassword } from './server';

export async function createAccount(
	ctx: MutationCtx,
	input: {
		email: string;
		name: string;
		role: Role;
		phone?: string;
		title?: string;
		council?: string;
		licenseNo?: string;
		clinicId?: Id<'clinics'>;
		patientId?: Id<'patients'>;
		password?: string;
		createdBy?: Id<'users'>;
	}
) {
	const email = input.email.trim().toLowerCase();
	if (!/^\S+@\S+\.\S+$/.test(email)) throw new ConvexError('A valid email address is required for login.');
	const existing = await ctx.db
		.query('users')
		.withIndex('by_email', (q) => q.eq('email', email))
		.unique();
	if (existing) throw new ConvexError(`A user with the email ${email} already exists.`);
	const password = input.password ?? tempPassword();
	const salt = randomToken(16);
	const { password: _p, ...rest } = input;
	const userId = await ctx.db.insert('users', {
		...rest,
		email,
		passwordHash: await hashPassword(password, salt),
		salt,
		status: 'active',
		mustChangePassword: !input.password
	});
	return { userId, email, password };
}
