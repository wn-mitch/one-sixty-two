import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/**
 * Universal links: the home page, shared challenge, replay, head-to-head and draft report links, and the daily, open in the iOS app when it is
 * installed. The app ID is the team ID and bundle ID from `ios/project.yml`; Apple's CDN fetches this over HTTPS
 * with no redirect, and the app claims the domain with its `applinks:162-0.dev` entitlement.
 */
export const GET: RequestHandler = () => json({
	applinks: {
		details: [{
			appIDs: ['22DBQNXMQ9.dev.162-0.ios'],
			components: [{ '/': '/' }, { '/': '/h2h' }, { '/': '/h2h/*' }, { '/': '/c/*' }, { '/': '/r/*' }, { '/': '/d/*' }, { '/': '/daily' }, { '/': '/daily/*' }]
		}]
	}
}, { headers: { 'cache-control': 'public, max-age=3600' } });
