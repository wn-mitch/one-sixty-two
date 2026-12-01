import { tick } from 'svelte';
import type { Action } from 'svelte/action';
import { GEM_RING, GEMHOLO, materialFor } from '../cards/finish.ts';
import { roles } from '../cards/tokens.ts';
import { dailyLabel } from '../game/daily.ts';
import { seasonGrade } from '../game/grade.ts';
import { THEME_FRANCHISES } from './style.ts';
import type { ShareRenderModel } from './types.ts';

/** Each era look prints the whole season as one oversized card of that decade's card front. */
export const SHARE_ERAS = ['1950s', '1960s', '1970s', '1980s', '1990s', '2000s', '2010s', '2020s'] as const;
export type ShareEra = (typeof SHARE_ERAS)[number];
/** The card finish ladder an era look climbs: Silver foil, Gold emboss, Gem holo. */
export type ShareTier = 'foil' | 'emboss' | 'gem';

/** What every era prints, in the team colours and tier material; each era only arranges it. */
export function eraParts(model: ShareRenderModel) {
	const style = model.style!;
	const tier: ShareTier = style.tier ?? 'foil';
	const material = materialFor(tier);
	const theme = style.theme;
	const k = roles({ primary: theme?.ground ?? '#22303f', secondary: theme?.accent ?? '#b5d93a' });
	const club = theme ? THEME_FRANCHISES.find(([id]) => id === theme.franchiseId)?.[1] ?? null : null;
	const record = model.record;
	const vars = {
		'--stock': k.stock, '--field': k.field, '--on-field': k.onField, '--ink': k.fieldOnStock, '--display': k.display,
		'--accent': k.accent, '--on-accent': k.onAccent, '--accent-ink': k.accentOnStock, '--echo': k.echo, '--paper': k.paper,
		'--on-paper': k.fieldOnPaper, '--dark': k.dark, '--raised': k.raised, '--muted-dark': k.mutedOnDark, '--tint-dark': k.tintOnDark,
		'--stripe': k.stripe, '--stripe-field': k.stripeOnField,
		'--pennant-w': model.daily ? '50cqw' : '64cqw',
		'--stamp': material.stamp, '--emb': material.emb, '--ring': GEM_RING, '--holo': GEMHOLO
	};
	return {
		tier,
		k,
		club,
		logo: theme?.logo ?? null,
		headline: style.nameplate?.name ?? club ?? '162-0',
		record,
		grade: seasonGrade(record.wins, record.losses),
		park: model.homeStadium.name,
		daily: model.daily ? `Daily ${dailyLabel(model.daily)}` : null,
		subline: [model.homeStadium.name, model.daily ? `Daily ${dailyLabel(model.daily)}` : null, club].filter(Boolean).join(' · '),
		stats: [
			{ label: 'Scored', value: record.runsFor.toLocaleString('en-US') },
			{ label: 'Allowed', value: record.runsAgainst.toLocaleString('en-US') },
			{ label: 'Streak', value: String(record.longestWinningStreak) }
		],
		brags: (style.brags ?? []).slice(0, 2),
		vars: `--mx:35%;--my:40%;--lx:-.45;--ly:-.75;${Object.entries(vars).map(([name, value]) => `${name}:${value}`).join(';')}`
	};
}

/**
 * Shrinks a one-line name until it fits its box, rechecking once web fonts land so the capture,
 * which waits for fonts, always sees the fitted size.
 */
export const fitLine: Action<HTMLElement, string> = node => {
	const fit = () => {
		node.style.fontSize = '';
		let size = parseFloat(getComputedStyle(node).fontSize);
		while (node.scrollWidth > node.clientWidth + 1 && size > 12) {
			size *= 0.94;
			node.style.fontSize = `${size}px`;
		}
	};
	fit();
	void document.fonts?.ready.then(fit);
	// The action updates before Svelte writes the new text, so refitting waits for that write.
	return { update: () => void tick().then(fit) };
};
