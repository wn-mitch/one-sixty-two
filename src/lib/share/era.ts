import { tick } from 'svelte';
import type { Action } from 'svelte/action';
import { GEM_RING, GEMHOLO, materialFor } from '../cards/finish.ts';
import { contrast, roles } from '../cards/tokens.ts';
import { dailyLabel } from '../game/daily.ts';
import { theme as themeOf } from '../game/themes.ts';
import { seasonGrade } from '../game/grade.ts';
import { shareMarkGround, THEME_FRANCHISES, type ShareTier } from './style.ts';
import type { ShareRenderModel } from './types.ts';

export { SHARE_ERAS, type ShareEra, type ShareTier } from './style.ts';

/** What every era prints, in the team colours and tier material; each era only arranges it. */
export function eraParts(model: ShareRenderModel) {
	const style = model.style!;
	const tier: ShareTier = style.tier ?? 'base';
	const material = materialFor(tier);
	const theme = style.theme;
	const k = roles({ primary: theme?.ground ?? '#22303f', secondary: theme?.accent ?? '#b5d93a' });
	const club = theme ? THEME_FRANCHISES.find(([id]) => id === theme.franchiseId)?.[1] ?? null : null;
	const record = model.record;
	const vars = {
		'--stock': k.stock, '--field': k.field, '--on-field': k.onField, '--ink': k.fieldOnStock, '--display': k.display,
		'--accent': k.accent, '--on-accent': k.onAccent, '--accent-ink': k.accentOnStock, '--echo': contrast(k.echo, k.field) >= 3 ? k.echo : k.accent, '--paper': k.paper,
		'--on-paper': k.fieldOnPaper, '--dark': k.dark, '--raised': k.raised, '--muted-dark': k.mutedOnDark, '--tint-dark': k.tintOnDark,
		'--stripe': k.stripe, '--stripe-field': k.stripeOnField,
		// Without a club there is no pennant, so the roster takes its room.
		'--pennant-w': club ? '60cqw' : '0cqw', '--mark-ground': shareMarkGround(theme?.franchiseId),
		// Standard prints its trim flat in the club's second colour where the metals stamp foil.
		'--stamp': tier === 'base' ? k.accent : material.stamp, '--emb': material.emb, '--ring': GEM_RING, '--holo': GEMHOLO
	};
	const stamp = model.daily ? (model.theme ? `Event · ${themeOf(model.theme).name} · ${dailyLabel(model.daily)}` : `Daily ${dailyLabel(model.daily)}`) : null;
	return {
		tier,
		k,
		club,
		logo: theme?.logo ?? null,
		// The top line is the player's board name when they wear a nameplate; otherwise the record leads the image and the
		// stat row leads with the grade instead of repeating it.
		headline: style.nameplate?.name ?? `${record.wins}–${record.losses}`,
		lead: style.nameplate ? { label: 'Final record', value: `${record.wins}–${record.losses}`, graded: true } : { label: 'Season grade', value: seasonGrade(record.wins, record.losses) ?? '–', graded: false },
		record,
		grade: seasonGrade(record.wins, record.losses),
		park: model.homeStadium.name,
		/** The park with the daily date, for eras that show the date with the park. */
		parkLine: [model.homeStadium.name, stamp].filter(Boolean).join(' · '),
		daily: stamp,
		subline: [model.homeStadium.name, stamp, club].filter(Boolean).join(' · '),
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
