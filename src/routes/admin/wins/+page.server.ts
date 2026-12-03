import { redirect } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import type { PageServerLoad } from './$types';
import { ADMIN_COOKIE, adminSecret, isAdminCookieValid } from '#lib/server/admin-auth.ts';
import { loadAdminWins } from '#lib/server/admin-wins.ts';

/** Signed-in admins only; anyone else signs in on the dashboard first. */
export const load: PageServerLoad = async ({ cookies, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const secret = adminSecret(env);
	if (!secret || !(await isAdminCookieValid(cookies.get(ADMIN_COOKIE), secret))) redirect(303, '/admin');
	try {
		return { wins: await loadAdminWins(env), error: null };
	} catch (caught) {
		return { wins: null, error: caught instanceof Error ? caught.message : 'Could not load win data from D1.' };
	}
};
