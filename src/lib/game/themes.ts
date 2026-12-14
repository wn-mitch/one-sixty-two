import type { DraftRulePolicy } from './rules.ts';

/**
 * The themes a day's event daily can play under (`design/daily/themes.md`). Each overrides part of the
 * draft rules; a replay stores its theme, so adding one here never changes a past day.
 */
export const THEMES = {
	'farm-system': {
		name: 'Farm System',
		summary: 'No jackpot packs today. Every pack is a franchise.',
		rules: { jackpots: { guaranteed: 0, chance: 0, size: 6, shortlist: 8 } }
	}
} as const satisfies Record<string, { name: string; summary: string; rules: Partial<Pick<DraftRulePolicy, 'jackpots' | 'extraPacks'>> }>;

export type ThemeId = keyof typeof THEMES;

const IDS = (Object.keys(THEMES) as ThemeId[]).sort();

export function isTheme(value: unknown): value is ThemeId {
	return typeof value === 'string' && Object.prototype.hasOwnProperty.call(THEMES, value);
}

/** The theme a seed picks from the built themes; repeats across days are expected. */
export function themeFor(random: () => number): ThemeId {
	return IDS[Math.floor(random() * IDS.length)];
}
