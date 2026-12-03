export const ADMIN_COOKIE = '1620_admin';
const SESSION_CONTEXT = '162-0-admin-session-v1';

async function sha256(text: string): Promise<Uint8Array> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return new Uint8Array(digest);
}

function toHex(bytes: Uint8Array): string {
	let hex = '';
	for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
	return hex;
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
	return diff === 0;
}

export function adminSecret(env: { ADMIN_TOKEN?: string }): string | null {
	const value = env.ADMIN_TOKEN?.trim();
	return value && value.length > 0 ? value : null;
}

/** Derives a session cookie value from the Worker secret so the raw secret is never stored in cookies. */
export async function adminCookieValue(secret: string): Promise<string> {
	return toHex(await sha256(`${SESSION_CONTEXT}:${secret}`));
}

/** Constant-time token check via SHA-256 digest comparison. */
export async function verifyAdminToken(candidate: string, secret: string): Promise<boolean> {
	const [a, b] = await Promise.all([sha256(candidate.trim()), sha256(secret)]);
	return equalBytes(a, b);
}

export async function isAdminCookieValid(cookieValue: string | undefined, secret: string): Promise<boolean> {
	if (!cookieValue) return false;
	const expected = await adminCookieValue(secret);
	const [a, b] = await Promise.all([sha256(cookieValue), sha256(expected)]);
	return equalBytes(a, b);
}
