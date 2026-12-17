import { env, withEnv } from 'cloudflare:workers';
import type { Handle } from '@sveltejs/kit/hooks';

export const handle: Handle = ({ event, resolve }) => {
	if (!import.meta.env.DEV) return resolve(event);

	// Wrangler indexes the last Worker build. In dev the browser and verifier must both read Vite's static files.
	const assets: typeof env.ASSETS = {
		fetch(input, init) {
			const url = new URL(input instanceof Request ? input.url : input);
			return event.fetch(url.pathname + url.search, init);
		}
	};
	return withEnv({ ...env, ASSETS: assets }, () => resolve(event));
};
