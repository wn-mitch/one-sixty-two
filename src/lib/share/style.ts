import { contrast, DARK, INK, mix, PAPER, toward } from '../cards/tokens.ts';
import type { MediaManifest } from '../media/types.ts';
import { honourBrag } from '../game/monthly.ts';

/**
 * The clubs a share theme can wear, each with the two colours its uniforms pair: a ground the image is printed
 * on and an accent for the record, rules and link. Media carries one colour per club, which is not enough to
 * read as the Braves' navy and red, so the palette lives here; media supplies only the logo.
 */
export const THEME_FRANCHISES = [
	['ANA', 'Angels', '#003263', '#BA0021'], ['ARI', 'Diamondbacks', '#A71930', '#E3D4AD'], ['ATL', 'Braves', '#13274F', '#CE1141'],
	['BAL', 'Orioles', '#27251F', '#DF4601'], ['BOS', 'Red Sox', '#0C2340', '#BD3039'], ['CHC', 'Cubs', '#0E3386', '#CC3433'],
	['CHW', 'White Sox', '#27251F', '#C4CED4'], ['CIN', 'Reds', '#C6011F', '#F4F4F4'], ['CLE', 'Guardians', '#00385D', '#E50022'],
	['COL', 'Rockies', '#33006F', '#C4CED4'], ['DET', 'Tigers', '#0C2340', '#FA4616'], ['FLA', 'Marlins', '#111111', '#00A3E0'],
	['HOU', 'Astros', '#002D62', '#EB6E1F'], ['KCR', 'Royals', '#004687', '#BD9B60'], ['LAD', 'Dodgers', '#005A9C', '#EF3E42'],
	['MIL', 'Brewers', '#12284B', '#FFC52F'], ['MIN', 'Twins', '#002B5C', '#D31145'], ['NYM', 'Mets', '#002D72', '#FF5910'],
	['NYY', 'Yankees', '#0C2340', '#C4CED3'], ['OAK', 'Athletics', '#003831', '#EFB21E'], ['PHI', 'Phillies', '#002D72', '#E81828'],
	['PIT', 'Pirates', '#27251F', '#FDB827'], ['SDP', 'Padres', '#2F241D', '#FFC425'], ['SEA', 'Mariners', '#0C2C56', '#18A7A0'],
	['SFG', 'Giants', '#27251F', '#FD5A1E'], ['STL', 'Cardinals', '#0C2340', '#C41E3A'], ['TBD', 'Rays', '#092C5C', '#8FBCE6'],
	['TEX', 'Rangers', '#003278', '#C0111F'], ['TOR', 'Blue Jays', '#134A8E', '#E8291C'], ['WSN', 'Nationals', '#14225A', '#AB0003']
] as const satisfies readonly (readonly [string, string, string, string])[];

// These marks read best on dark stock. The other current logo assets read best on light stock.
const DARK_MARK_GROUNDS = new Set(['BAL', 'CIN', 'FLA', 'MIL', 'PHI', 'PIT', 'SEA', 'TOR']);

export function shareMarkGround(franchiseId: string | null | undefined): string {
	return franchiseId && DARK_MARK_GROUNDS.has(franchiseId) ? '#19212e' : '#f5f7fa';
}

/** The metal a nameplate tag is stamped in, cheapest first; each metal needs the one before it. */
export const NAMEPLATE_FINISHES = [
	{ id: 'chrome', name: 'Chrome' },
	{ id: 'gold', name: 'Gold' },
	{ id: 'holo', name: 'Holo' }
] as const;
export type NameplateFinish = (typeof NAMEPLATE_FINISHES)[number]['id'];

/** Each era look prints the whole season as one oversized card of that decade's card front. */
export const SHARE_ERAS = ['1950s', '1960s', '1970s', '1980s', '1990s', '2000s', '2010s', '2020s'] as const;
export type ShareEra = (typeof SHARE_ERAS)[number];
/** The ladder a share image climbs, in the cards' own finishes: Standard is plain print and free, and each metal needs the one below it. */
export const SHARE_TIERS = [
	{ id: 'base', name: 'Standard' },
	{ id: 'foil', name: 'Silver foil' },
	{ id: 'emboss', name: 'Gold emboss' },
	{ id: 'gem', name: 'Gem holo' }
] as const;
export type ShareTier = (typeof SHARE_TIERS)[number]['id'];

export const THEME_PREFIX = 'theme:';
export const NAMEPLATE_ITEM = 'nameplate';
export const ERA_PREFIX = 'share-era:';
export const TIER_PREFIX = 'share-tier:';

/** The unlock for one nameplate metal: the first is the original nameplate unlock. */
export function nameplateItem(finish: NameplateFinish): string {
	return finish === NAMEPLATE_FINISHES[0].id ? NAMEPLATE_ITEM : `${NAMEPLATE_ITEM}:${finish}`;
}

/** The unlocks a nameplate metal needs: itself and every metal below it. */
export function nameplateLadder(finish: NameplateFinish): string[] {
	return NAMEPLATE_FINISHES.slice(0, NAMEPLATE_FINISHES.findIndex(entry => entry.id === finish) + 1).map(entry => nameplateItem(entry.id));
}

/** The tier unlocks a tier needs: itself and every rung below it. */
export function tierLadder(tier: ShareTier): string[] {
	return SHARE_TIERS.slice(0, SHARE_TIERS.findIndex(entry => entry.id === tier) + 1).map(entry => `${TIER_PREFIX}${entry.id}`);
}

/**
 * What the device chose, as stored: the theme, era and tier unlock ids, the nameplate finish (null hides the
 * tag), and the earned honour to print (`honourKey`). An era look always has a tier; a tier without an era frames the standard layout.
 */
export type ShareStyleChoice = { theme: string | null; nameplate: NameplateFinish | null; era: string | null; tier: string | null; brag: string | null };
export const NO_SHARE_STYLE: ShareStyleChoice = { theme: null, nameplate: null, era: null, tier: null, brag: null };

/** The style one share image is drawn in, resolved against media; part of the render model. */
export interface ShareStyle {
	theme: { franchiseId: string; ground: string; accent: string; logo: string | null } | null;
	/** The board name the server last accepted from this device, and the theme's club. */
	nameplate: { name: string; team: string | null; finish: NameplateFinish } | null;
	/** An era look prints the whole season as one oversized card of that decade, in a card finish tier. */
	era?: ShareEra;
	tier?: ShareTier;
	/** Earned honours, such as a monthly board finish; the image prints up to two. */
	brags?: readonly { label: string; detail?: string }[];
}

export function isNameplateFinish(value: unknown): value is NameplateFinish {
	return NAMEPLATE_FINISHES.some(finish => finish.id === value);
}

/**
 * Resolves a stored choice for one season's images. A nameplate needs a board name the daily board accepted,
 * so the image never prints a name the filter has not seen. A theme shows its club's logo when media has one.
 */
export function resolveShareStyle(choice: ShareStyleChoice | null | undefined, tagName: string | null | undefined, media: MediaManifest | null): ShareStyle | null {
	if (!choice) return null;
	const club = THEME_FRANCHISES.find(([id]) => `${THEME_PREFIX}${id}` === choice.theme);
	const theme = club ? { franchiseId: club[0], ground: club[2], accent: club[3], logo: media?.teams[club[0]]?.logo?.url ?? null } : null;
	const nameplate = choice.nameplate && tagName ? { name: tagName, team: theme?.franchiseId ?? null, finish: choice.nameplate } : null;
	const era = SHARE_ERAS.find(id => `${ERA_PREFIX}${id}` === choice.era);
	const tier = SHARE_TIERS.find(entry => `${TIER_PREFIX}${entry.id}` === choice.tier)?.id;
	// A metal finish frames the standard image too; Standard leaves it unframed.
	const look = era ? { era, tier: tier ?? 'base' as const } : tier && tier !== 'base' ? { tier } : {};
	const brag = honourBrag(choice.brag);
	return theme || nameplate || era || tier || brag ? { theme, nameplate, ...look, ...(brag ? { brags: [brag] } : {}) } : null;
}

/**
 * The share image's colours as CSS custom properties. Without a theme the artwork keeps its stock values.
 * A theme prints on a deepened club ground and lifts the club accent until it reads against it;
 * the club colour itself is `--share-team`.
 */
export function shareStyleVars(style: ShareStyle | null | undefined): string | undefined {
	const theme = style?.theme;
	if (!theme) return undefined;
	const bg = mix(theme.ground, DARK, 0.3);
	const accent = toward(theme.accent, PAPER, bg, 3.5);
	const color = theme.accent;
	const vars: Record<string, string> = {
		'--share-bg': bg,
		'--share-deep': mix(theme.ground, DARK, 0.8),
		'--share-raised': mix(color, DARK, 0.62),
		'--share-ink': PAPER,
		'--share-muted': mix(PAPER, theme.ground, 0.3),
		'--share-dim': mix(PAPER, bg, 0.55),
		'--share-line': mix(accent, bg, 0.65),
		'--share-accent': accent,
		'--share-on-accent': contrast(accent, INK) >= contrast(accent, PAPER) ? INK : PAPER,
		'--share-team': color
	};
	return Object.entries(vars).map(([name, value]) => `${name}:${value}`).join(';');
}
