import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import type { RequestHandler } from './$types';
import { DailyRequestError, setDeviceTeam } from '#lib/server/daily-standings.ts';
import { uploadAllowed } from '#lib/server/rate-limit.ts';

const NO_STORE = { 'cache-control': 'no-store' } as const;

/** Updates this device's chosen club icon (`{ token, team }`) for daily and monthly leaderboards. */
export const POST: RequestHandler = async ({ request }) => {
	if (!(await uploadAllowed(env.UPLOAD_LIMIT, request))) return json({ message: 'Too many requests. Please wait a minute and retry.' }, { status: 429, headers: { 'retry-after': '60' } });
	let body: unknown;
	try { body = await request.json(); }
	catch { return json({ message: 'The request is invalid.' }, { status: 400, headers: NO_STORE }); }
	try { return json(await setDeviceTeam(env, body), { headers: NO_STORE }); }
	catch (error) {
		if (error instanceof DailyRequestError) return json({ message: error.message }, { status: error.status, headers: NO_STORE });
		console.error('Daily team update failed unexpectedly', error);
		return json({ message: 'Daily standings are unavailable. Please retry.' }, { status: 503, headers: NO_STORE });
	}
};
