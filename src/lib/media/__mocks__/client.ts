import { loadMedia as realLoadMedia, loadMediaWithProvenance as realLoadMediaWithProvenance } from '../client.ts';
import type { MediaManifest } from '../types.ts';

export * from '../client.ts';

let override: (() => Promise<MediaManifest>) | undefined;

// Keep media selectors uninstrumented: each call receives the complete runtime index.
export function loadMedia(): Promise<MediaManifest> {
	return (override ?? realLoadMedia)();
}

/** The credits page reads the provenance manifest; an override stands in for it as well. */
export function loadMediaWithProvenance(): Promise<MediaManifest> {
	return (override ?? realLoadMediaWithProvenance)();
}

export function setMediaLoader(next?: () => Promise<MediaManifest>): void {
	override = next;
}
