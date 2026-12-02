import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import type { RequestHandler } from './$types';
import { uploadAllowed } from '#lib/server/rate-limit.ts';
import { recordShopUnlocks, shopTelemetryError } from '#lib/server/shop-telemetry.ts';

const NO_STORE = { 'cache-control': 'no-store' } as const;

/** Records device cosmetic unlocks: `{ token, items }`. */
export const POST: RequestHandler = async ({ request }) => {
	if (!(await uploadAllowed(env.UPLOAD_LIMIT, request))) {
		return json({ message: 'Too many requests. Please wait a minute and retry.' }, { status: 429, headers: { ...NO_STORE, 'retry-after': '60' } });
	}
	let body: unknown;
	try { body = await request.json(); }
	catch { return json({ message: 'The unlock payload is invalid.' }, { status: 400, headers: NO_STORE }); }
	try { return json(await recordShopUnlocks(env, body), { headers: NO_STORE }); }
	catch (error) { return shopTelemetryError(error); }
};
