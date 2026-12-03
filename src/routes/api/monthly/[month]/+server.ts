import { json } from '@sveltejs/kit';
import { env, waitUntil } from 'cloudflare:workers';
import type { RequestHandler } from './$types';
import { verifyBoard } from '#lib/server/daily-board.ts';
import { DailyRequestError, liveDates } from '#lib/server/daily-standings.ts';
import { monthlyBoard, monthlyView } from '#lib/server/monthly-board.ts';
import { ReplayUnavailableError } from '#lib/server/replays.ts';

const NO_STORE = { 'cache-control': 'no-store' } as const;

function errorResponse(error: unknown): Response {
	if (error instanceof DailyRequestError) return json({ message: error.message }, { status: error.status, headers: NO_STORE });
	if (!(error instanceof ReplayUnavailableError)) console.error('Monthly standings request failed unexpectedly', error);
	return json({ message: 'Monthly standings are unavailable. Please retry.' }, { status: 503, headers: NO_STORE });
}

/** Like the daily standings, viewing a live month checks one more of each live day's runs after the response. */
function verifyLive(final: boolean): void {
	if (final) return;
	waitUntil((async () => { for (const date of liveDates(new Date())) await verifyBoard(env, date, 1); })()
		.catch(error => console.error('Daily verification failed', error)));
}

/** The month's Ball Knower board for any viewer. */
export const GET: RequestHandler = async ({ params }) => {
	try {
		const view = await monthlyBoard(env, params.month);
		verifyLive(view.final);
		return json(view, { headers: { 'cache-control': view.final ? 'public, max-age=3600' : 'public, max-age=60' } });
	} catch (error) { return errorResponse(error); }
};

/** The board with this device's month and earned honours: `{ token }`. */
export const POST: RequestHandler = async ({ params, request }) => {
	let body: unknown;
	try { body = await request.json(); }
	catch { return json({ message: 'The request is invalid.' }, { status: 400, headers: NO_STORE }); }
	try {
		const view = await monthlyView(env, params.month, body);
		verifyLive(view.final);
		return json(view, { headers: NO_STORE });
	} catch (error) { return errorResponse(error); }
};
