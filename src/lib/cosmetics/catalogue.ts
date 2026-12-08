import type { Finish } from '../cards/finish.ts';
import { PLATES, type FoilPlate } from '../cards/surface/foil-plates.ts';
import { FILMS, PALETTES, type HoloPattern } from '../cards/surface/holo-films.ts';
import { ERA_PREFIX, NAMEPLATE_FINISHES, nameplateItem, SHARE_ERAS, SHARE_TIERS, THEME_FRANCHISES, THEME_PREFIX, TIER_PREFIX, type NameplateFinish, type ShareTier } from '../share/style.ts';

export type CustomTier = 'foil' | 'emboss' | 'gem';
export type CardAppearance = { plate?: FoilPlate; film?: HoloPattern; palette?: number };
export type CosmeticItem = {
 id: string; name: string; kind: 'plate' | 'film' | 'colorway' | 'theme' | 'nameplate' | 'share-era' | 'share-tier';
 plate?: FoilPlate; film?: HoloPattern; franchiseId?: string; cost: number;
};

const plates: readonly CosmeticItem[] = PLATES.map(plate => ({ id: `plate:${plate.name}`, name: plate.name, kind: 'plate', plate: plate.name as FoilPlate, cost: 1 }));
const films: readonly CosmeticItem[] = FILMS.map(film => ({ id: `film:${film.name}`, name: film.name, kind: 'film', film: film.name as HoloPattern, cost: 1 }));
const stock: readonly CosmeticItem[] = [];
/** Palette numbers retain their shipped shader indices; custom editing is not a shop colorway. */
export const COLORWAYS: readonly { id: string; name: string; palette: number }[] = PALETTES
 .map((palette, index) => ({ id: palette.name, name: palette.name, palette: index }))
 .filter(palette => palette.id !== 'custom');
const colorways: readonly CosmeticItem[] = COLORWAYS.map(colorway => ({ id: colorwayItemId(colorway.id), name: colorway.name, kind: 'colorway', cost: 1 }));
/**
 * Share image styles cost more than card finishes: a regular daily player earns about 60 coins a month,
 * so a theme and a nameplate are about a week of play, an era look half a month, and the Gem ladder a season of
 * dailies. An era look is 15 in Standard print; Silver (10), Gold and then Gem are upgrades, each needing the rung below.
 * The nameplate climbs the same way: Chrome (5), then Gold and Holo.
 */
export const SHARE_STYLE_COSTS = { theme: 10, era: 15 } as const;
export const NAMEPLATE_COSTS: Record<NameplateFinish, number> = { chrome: 5, gold: 10, holo: 15 };
export const SHARE_TIER_COSTS: Record<ShareTier, number> = { base: 0, foil: 10, emboss: 40, gem: 80 };
const themes: readonly CosmeticItem[] = THEME_FRANCHISES.map(([franchiseId, name]) => ({ id: `${THEME_PREFIX}${franchiseId}`, name, kind: 'theme', franchiseId, cost: SHARE_STYLE_COSTS.theme }));
const nameplates: readonly CosmeticItem[] = NAMEPLATE_FINISHES.map(finish => ({ id: nameplateItem(finish.id), name: `${finish.name} nameplate`, kind: 'nameplate', cost: NAMEPLATE_COSTS[finish.id] }));
const eras: readonly CosmeticItem[] = SHARE_ERAS.map(era => ({ id: `${ERA_PREFIX}${era}`, name: era, kind: 'share-era', cost: SHARE_STYLE_COSTS.era }));
const tiers: readonly CosmeticItem[] = SHARE_TIERS.map(tier => ({ id: `${TIER_PREFIX}${tier.id}`, name: tier.name, kind: 'share-tier', cost: SHARE_TIER_COSTS[tier.id] }));
export const COSMETICS: readonly CosmeticItem[] = [...plates, ...films, ...colorways, ...themes, ...nameplates, ...eras, ...tiers];

/** The unlock that owns a colorway; colorways recolor any Gem holo, including an era's own film. */
export function colorwayItemId(colorway: string): string {
 return `colorway:${colorway}`;
}

export function costOf(id: string): number {
 const item = COSMETICS.find(entry => entry.id === id);
 if (!item) throw new Error('Unknown cosmetic finish.');
 return item.cost;
}

export function itemsForTier(tier: Finish): readonly CosmeticItem[] {
 return tier === 'gem' ? films : tier === 'foil' || tier === 'emboss' ? plates : stock;
}

/** A finish's player-facing name: `diamond-plate` reads as Diamond Plate. */
export function finishName(item: Pick<CosmeticItem, 'name'> & { kind?: CosmeticItem['kind'] }): string {
 if (item.kind === 'theme') return `${item.name} theme`;
 if (item.kind === 'share-era') return `${item.name} share look`;
 if (item.kind === 'share-tier') return item.name;
 if (item.name === 'hgh') return 'Biology';
 if (item.name === 'hgh-sequence') return 'Proteins';
 return item.name.split(/[-_\s]+/).filter(Boolean).map(word => word[0]!.toUpperCase() + word.slice(1)).join(' ');
}

/** Null leaves the card's original era finish untouched. */
export function appearanceFor(itemId: string | null, colorway: string | null = null): CardAppearance {
 const item = itemId === null ? null : COSMETICS.find(item => item.id === itemId);
 if (itemId !== null && (!item || (item.kind !== 'plate' && item.kind !== 'film'))) throw new Error('Unknown cosmetic finish.');
 // Without an item the era keeps its own plate or film; a colorway recolors that film.
 if (!item) return colorway === null ? {} : { palette: paletteOf(colorway) };
 if (item.kind === 'plate') {
  if (colorway !== null) throw new Error('Colorways are only available for Gem holo patterns.');
  return { plate: item.plate };
 }
 return colorway === null ? { film: item.film } : { film: item.film, palette: paletteOf(colorway) };
}

function paletteOf(colorway: string): number {
 const palette = COLORWAYS.find(palette => palette.id === colorway);
 if (!palette) throw new Error('Unknown holo colorway.');
 return palette.palette;
}
