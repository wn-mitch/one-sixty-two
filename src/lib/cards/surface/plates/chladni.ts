import { definePlate } from './plate.ts';

/**
 * Chladni: an acoustic standing-wave metal plate. Harmonic vibration modes sculpt the foil into resonant bowls,
 * while crisp beaded nodal ridges trace the silent zero-crossings where fine metallic grains settle.
 */
export default definePlate({
	name: 'chladni',
	feature: 0.13,
	gain: 0.48,
	params: {
		modeM: { value: 3, min: 1, max: 9, step: 1, note: 'First harmonic mode number.' },
		modeN: { value: 5, min: 2, max: 11, step: 1, note: 'Second harmonic mode number.' },
		symmetry: { value: -1, min: -1, max: 1, step: 0.05, note: 'Blends antisymmetric (-1) and symmetric (+1) nodal modes.' },
		ridge: { value: 0.15, min: 0.04, max: 0.4, step: 0.01, note: 'Width of the beaded nodal ridges.' },
		grains: { value: 0.55, min: 0, max: 1.5, step: 0.05, note: 'Granular texture along the settled nodal lines.' }
	},
	helpers: `
// Evaluates a square-plate Chladni eigenfunction centered on the card.
// Returns x = standing wave value, y = gradient magnitude (for even-width nodal lines).
vec2 chladniField(vec2 p, float scale, float m, float n, float sym) {
	// Center on the 5x7 card even when scale or plateScale changes.
	vec2 u = (p - CARD * 0.5 * scale * plateScale) * 0.42;
	float pi = 3.14159265;
	float cmx = cos(m * pi * u.x);
	float smx = sin(m * pi * u.x);
	float cny = cos(n * pi * u.y);
	float sny = sin(n * pi * u.y);
	float cnx = cos(n * pi * u.x);
	float snx = sin(n * pi * u.x);
	float cmy = cos(m * pi * u.y);
	float smy = sin(m * pi * u.y);
	float f = cmx * cny + sym * cnx * cmy;
	float dfx = -m * pi * smx * cny - sym * n * pi * snx * cmy;
	float dfy = -n * pi * cmx * sny - sym * m * pi * cnx * smy;
	return vec2(f, max(length(vec2(dfx, dfy)), 0.35));
}
`,
	height: `
	vec2 ch = chladniField(p, scale, modeM, modeN, symmetry);
	// Distance to the nodal curve in wave-normalized units so ridges stay uniform across steep and gentle crossings.
	float dist = abs(ch.x) / ch.y;
	float node = exp(-(dist * dist) / max(ridge * ridge * 0.08, 1e-4));
	// Fine settled metallic filings along the nodal crest.
	float bead = 0.65 + 0.35 * (noise(p * 34.0) * 0.65 + noise(p * 78.0 + 4.3) * 0.35);
	float nodalRidge = node * mix(1.0, bead, clamp(grains, 0.0, 1.0));
	// Smooth resonant standing-wave bowls in the vibrating antinodes, plus faint harmonic contour rings.
	float bowl = 0.24 * abs(ch.x) + 0.045 * sin(abs(ch.x) * 18.0);
	return nodalRidge * 0.85 + bowl;
`,
	shade: `
	vec2 ch = chladniField(p, scale, modeM, modeN, symmetry);
	float dist = abs(ch.x) / ch.y;
	float node = exp(-(dist * dist) / max(ridge * ridge * 0.09, 1e-4));
	// Burnished dark antinode basins make the bright metallic nodal lines pop.
	float basin = smoothstep(0.15, 1.35, abs(ch.x)) * (1.0 - node);
	return vec2(basin * 0.34, basin * 0.28);
`,
	tint: `
	vec2 ch = chladniField(p, scale, modeM, modeN, symmetry);
	return temperTint(clamp(abs(ch.x) * 0.45 + 0.12, 0.0, 1.0));
`
});
