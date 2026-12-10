import { fail, redirect } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import type { Actions, PageServerLoad } from './$types';
import { ADMIN_COOKIE, adminCookieValue, adminSecret, isAdminCookieValid, verifyAdminToken } from '#lib/server/admin-auth.ts';
import { loadAdminDashboard, type AdminDashboardData } from '#lib/server/admin-bi.ts';
import { uploadAllowed } from '#lib/server/rate-limit.ts';
import { approveName, banName } from '#lib/server/daily-board.ts';
import { DailyRequestError } from '#lib/server/daily-standings.ts';

export type AdminPageData =
	| { configured: false; authenticated: false; dashboard: null; error: null }
	| { configured: true; authenticated: false; dashboard: null; error: null }
	| { configured: true; authenticated: true; dashboard: AdminDashboardData | null; error: string | null };

export const load: PageServerLoad = async ({ cookies, setHeaders }): Promise<AdminPageData> => {
	setHeaders({ 'cache-control': 'no-store' });
	const secret = adminSecret(env);
	if (!secret) {
		return { configured: false, authenticated: false, dashboard: null, error: null };
	}
	const authorized = await isAdminCookieValid(cookies.get(ADMIN_COOKIE), secret);
	if (!authorized) {
		return { configured: true, authenticated: false, dashboard: null, error: null };
	}
	try {
		const dashboard = await loadAdminDashboard(env);
		return { configured: true, authenticated: true, dashboard, error: null };
	} catch (caught) {
		return {
			configured: true,
			authenticated: true,
			dashboard: null,
			error: caught instanceof Error ? caught.message : 'Could not load dashboard data from D1.'
		};
	}
};

export const actions: Actions = {
	login: async ({ request, cookies, url }) => {
		if (!(await uploadAllowed(env.UPLOAD_LIMIT, request))) {
			return fail(429, { error: 'Too many login attempts. Please wait a minute and retry.' });
		}
		const secret = adminSecret(env);
		if (!secret) return fail(503, { error: 'ADMIN_TOKEN is not set on this Worker.' });
		const form = await request.formData();
		const token = String(form.get('token') ?? '');
		if (!token || !(await verifyAdminToken(token, secret))) {
			return fail(401, { error: 'Invalid admin token.' });
		}
		cookies.set(ADMIN_COOKIE, await adminCookieValue(secret), {
			path: '/admin',
			httpOnly: true,
			sameSite: 'lax',
			secure: url.protocol === 'https:',
			maxAge: 60 * 60 * 24 * 30
		});
		throw redirect(303, '/admin');
	},
	approveName: async ({ request, cookies }) => {
		const secret = adminSecret(env);
		if (!secret || !(await isAdminCookieValid(cookies.get(ADMIN_COOKIE), secret))) {
			return fail(401, { error: 'Sign in again to moderate names.' });
		}
		const form = await request.formData();
		try {
			await approveName(env, String(form.get('date') ?? ''), String(form.get('entry') ?? ''));
		} catch (caught) {
			if (caught instanceof DailyRequestError) return fail(caught.status, { error: caught.message });
			throw caught;
		}
		return { approved: true };
	},
	banName: async ({ request, cookies }) => {
		const secret = adminSecret(env);
		if (!secret || !(await isAdminCookieValid(cookies.get(ADMIN_COOKIE), secret))) {
			return fail(401, { error: 'Sign in again to moderate names.' });
		}
		const form = await request.formData();
		try {
			await banName(env, String(form.get('date') ?? ''), String(form.get('entry') ?? ''));
		} catch (caught) {
			if (caught instanceof DailyRequestError) return fail(caught.status, { error: caught.message });
			throw caught;
		}
		return { banned: true };
	},
	logout: async ({ cookies }) => {
		cookies.delete(ADMIN_COOKIE, { path: '/admin' });
		throw redirect(303, '/admin');
	}
};
