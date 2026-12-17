import { getContext, setContext } from 'svelte';

const originKey = Symbol('game origin');

/** The workshop opens game destinations outside its fixture. Live links use the app router. */
export function setGameOrigin(origin: string): void {
	setContext(originKey, origin);
}

export function gameLinks() {
	const origin = getContext<string | undefined>(originKey);
	return (path: string) => origin
		? { href: `${origin}${path}`, target: '_blank', rel: 'noreferrer' }
		: { href: path };
}
