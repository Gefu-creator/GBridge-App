/**
 * Time-based one-time passwords (RFC 6238, HMAC-SHA1, 30-second steps,
 * 6 digits) — compatible with Google Authenticator, Microsoft Authenticator,
 * 1Password, Authy and other authenticator apps. Uses only Web Crypto so it
 * runs in the default Convex runtime.
 */

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;
const DIGITS = 6;

export function base32Encode(bytes: Uint8Array) {
	let bits = 0;
	let value = 0;
	let out = '';
	for (const b of bytes) {
		value = (value << 8) | b;
		bits += 8;
		while (bits >= 5) {
			out += B32[(value >>> (bits - 5)) & 31];
			bits -= 5;
		}
	}
	if (bits > 0) out += B32[(value << (5 - bits)) & 31];
	return out;
}

export function base32Decode(input: string) {
	const clean = input.replace(/[\s=-]/g, '').toUpperCase();
	let bits = 0;
	let value = 0;
	const out: number[] = [];
	for (const ch of clean) {
		const idx = B32.indexOf(ch);
		if (idx < 0) throw new Error('Invalid base32 secret');
		value = (value << 5) | idx;
		bits += 5;
		if (bits >= 8) {
			out.push((value >>> (bits - 8)) & 255);
			bits -= 8;
		}
	}
	return new Uint8Array(out);
}

/** A new 160-bit secret, base32-encoded (the format authenticator apps expect). */
export function newTotpSecret() {
	const bytes = new Uint8Array(20);
	crypto.getRandomValues(bytes);
	return base32Encode(bytes);
}

export function otpauthUrl(secret: string, account: string, issuer = 'GBridge Diagnostics') {
	const label = encodeURIComponent(`${issuer}:${account}`);
	return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

export const currentStep = (now = Date.now()) => Math.floor(now / 1000 / STEP_SECONDS);

export async function totpAt(secret: string, step: number) {
	const key = await crypto.subtle.importKey(
		'raw',
		base32Decode(secret),
		{ name: 'HMAC', hash: 'SHA-1' },
		false,
		['sign']
	);
	const counter = new ArrayBuffer(8);
	const view = new DataView(counter);
	view.setUint32(0, Math.floor(step / 2 ** 32));
	view.setUint32(4, step >>> 0);
	const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter));
	const offset = mac[mac.length - 1] & 0x0f;
	const bin =
		((mac[offset] & 0x7f) << 24) |
		(mac[offset + 1] << 16) |
		(mac[offset + 2] << 8) |
		mac[offset + 3];
	return String(bin % 10 ** DIGITS).padStart(DIGITS, '0');
}

/**
 * Checks a code against the current step and one step either side (clock
 * drift). Returns the matching step so callers can refuse to accept the same
 * code twice, or null when the code is wrong.
 */
export async function verifyTotp(secret: string, code: string, notBeforeStep = -1, now = Date.now()) {
	const digits = code.replace(/\s/g, '');
	if (!/^\d{6}$/.test(digits)) return null;
	const step = currentStep(now);
	for (const s of [step, step - 1, step + 1]) {
		if (s <= notBeforeStep) continue;
		if ((await totpAt(secret, s)) === digits) return s;
	}
	return null;
}

/** Ten single-use recovery codes like `K7QM-2XPA`. */
export function newRecoveryCodes(count = 10) {
	const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
	return Array.from({ length: count }, () => {
		const a = new Uint8Array(8);
		crypto.getRandomValues(a);
		const s = Array.from(a, (b) => alphabet[b % alphabet.length]).join('');
		return `${s.slice(0, 4)}-${s.slice(4)}`;
	});
}

export const normalizeRecoveryCode = (code: string) =>
	code.replace(/[\s-]/g, '').toUpperCase().replace(/(.{4})(.{4})/, '$1-$2');
