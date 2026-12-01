import { describe, expect, it } from 'vitest';
import { PLATES } from '../cards/surface/foil-plates.ts';
import { FILMS, PALETTES } from '../cards/surface/holo-films.ts';
import { appearanceFor, COLORWAYS, COSMETICS, itemsForTier } from './catalogue.ts';

const SHOP_FILMS = FILMS.filter(film => !film.experimental);

describe('shipped cosmetic catalogue', () => {
 it('offers every shipped plate, film and colorway once for one token, without changing Base', () => {
  const finishes = COSMETICS.filter(item => item.kind === 'plate' || item.kind === 'film' || item.kind === 'colorway');
  expect(finishes).toHaveLength(PLATES.length + SHOP_FILMS.length + COLORWAYS.length);
  expect(COSMETICS.filter(item => item.kind === 'colorway').map(item => item.id)).toEqual(COLORWAYS.map(colorway => `colorway:${colorway.id}`));
  expect(new Set(COSMETICS.map(item => item.id)).size).toBe(COSMETICS.length);
  expect(finishes.every(item => item.cost === 1)).toBe(true);
  expect(itemsForTier('foil').map(item => item.name)).toEqual(PLATES.map(item => item.name));
  expect(itemsForTier('emboss')).toBe(itemsForTier('foil'));
  expect(itemsForTier('gem').map(item => item.name)).toEqual(SHOP_FILMS.map(item => item.name));
  expect(itemsForTier('base')).toEqual([]);
 });

 it('includes preset palettes at their original shader indices, but not the custom editor', () => {
  expect(COLORWAYS).toEqual(PALETTES.flatMap((palette, index) => palette.name === 'custom' ? [] : [{ id: palette.name, name: palette.name, palette: index }]));
  expect(appearanceFor('film:refractor', 'ice')).toEqual({ film: 'refractor', palette: PALETTES.findIndex(palette => palette.name === 'ice') });
  expect(appearanceFor('film:refractor')).toEqual({ film: 'refractor' });
  expect(appearanceFor('plate:brushed')).toEqual({ plate: 'brushed' });
  expect(appearanceFor(null)).toEqual({});
  // Without a pattern, a colorway recolors the era's own holo film.
  expect(appearanceFor(null, 'synthwave')).toEqual({ palette: PALETTES.findIndex(palette => palette.name === 'synthwave') });
 });

 it('rejects unknown finishes and palettes and never applies colorways to plates', () => {
  expect(() => appearanceFor('missing')).toThrow('Unknown cosmetic');
  expect(() => appearanceFor('film:refractor', 'custom')).toThrow('Unknown holo colorway');
  expect(() => appearanceFor('film:refractor', 'missing')).toThrow('Unknown holo colorway');
  expect(() => appearanceFor('plate:brushed', 'ice')).toThrow('only available for Gem');
  expect(() => appearanceFor('colorway:ice')).toThrow('Unknown cosmetic');
  expect(() => appearanceFor('theme:ATL')).toThrow('Unknown cosmetic');
 });
});
