import { appSettings } from '../game/settings.svelte.ts';

export interface CountUpOptions {
	to: number;
	from?: number;
	duration?: number;
	delay?: number;
	format?: (value: number) => string;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const defaultFormat = (value: number) => Math.round(value).toString();

/**
 * Animates a numeric text node from `from` to `to` with cubic ease-out on reveal.
 * Respects `appSettings.effectiveEnabled` and `prefers-reduced-motion`; when motion is
 * disabled, renders the final value immediately with no animation frames.
 */
export function countUp(node: HTMLElement, initial: CountUpOptions) {
	let raf = 0;
	let options = initial;

	function render(value: number): void {
		const fmt = options.format ?? defaultFormat;
		node.textContent = fmt(value);
	}

	function cancel(): void {
		if (raf) {
			cancelAnimationFrame(raf);
			raf = 0;
		}
	}

	function start(): void {
		cancel();
		const reduced =
			!appSettings.effectiveEnabled ||
			(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
		const from = options.from ?? 0;
		const to = options.to;
		const duration = options.duration ?? 900;
		const delay = options.delay ?? 80;

		if (reduced || duration <= 0 || from === to) {
			render(to);
			return;
		}

		render(from);
		let t0: number | null = null;
		const step = (ts: number) => {
			if (t0 === null) t0 = ts + delay;
			const p = Math.min(Math.max((ts - t0) / duration, 0), 1);
			const value = from + (to - from) * easeOutCubic(p);
			render(p < 1 ? value : to);
			if (p < 1) {
				raf = requestAnimationFrame(step);
			} else {
				raf = 0;
			}
		};
		raf = requestAnimationFrame(step);
	}

	const unsubscribe = appSettings.subscribe((settings) => {
		if (!settings.effectiveEnabled && raf) {
			cancel();
			render(options.to);
		}
	});

	start();

	return {
		update(next: CountUpOptions) {
			const changed = next.to !== options.to || next.from !== options.from;
			options = next;
			if (changed) start();
			else if (!raf) render(options.to);
		},
		destroy() {
			cancel();
			unsubscribe();
		}
	};
}
