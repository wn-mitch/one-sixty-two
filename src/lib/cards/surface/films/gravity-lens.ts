import { defineFilm } from './film.ts';

/**
 * Gravity lens: a Schwarzschild gravitational lens at the heart of the card. Tilting shifts a distant celestial
 * lattice and starfield behind the singularity, bending light into glowing holographic Einstein rings and
 * tangential shear arcs around a dark velvet event horizon and blazing photon sphere.
 */
export default defineFilm({
	name: 'gravity-lens',
	ground: 0.44,
	params: {
		mass: { value: 0.95, min: 0.35, max: 1.8, step: 0.05, note: 'Einstein ring radius in card units.' },
		horizon: { value: 0.42, min: 0.15, max: 0.75, step: 0.01, note: 'Event horizon shadow as a fraction of the Einstein radius.' },
		grid: { value: 2.6, min: 0.8, max: 7, step: 0.1, note: 'Density of the lensed celestial coordinate web.' },
		parallax: { value: 2.2, min: 0, max: 6, step: 0.1, note: 'How far card tilt shifts the background cosmos behind the lens.' },
		ringGlow: { value: 1.1, min: 0.2, max: 2, step: 0.05, note: 'Brightness of the relativistic photon sphere.' }
	},
	helpers: `
// Evaluates a distant starfield and crisp coordinate meridian web at source-plane coordinate s.
// Returns x = web line coverage, y = star brightness, z = cell hash for per-region hue shift.
vec3 gravityLensCosmos(vec2 s, float grid, float aa) {
	vec2 g = s * grid;
	vec2 cell = floor(g);
	vec2 f = fract(g) - 0.5;
	float lineDist = min(abs(f.x), abs(f.y)) / max(grid, 0.1);
	float lineWidth = 0.014;
	float web = 1.0 - smoothstep(lineWidth, lineWidth + aa * 1.4, lineDist);
	// Finer sub-meridians at half-cell intervals.
	vec2 f2 = fract(g * 2.0) - 0.5;
	float subDist = min(abs(f2.x), abs(f2.y)) / max(grid * 2.0, 0.1);
	float subWeb = (1.0 - smoothstep(lineWidth * 0.45, lineWidth * 0.45 + aa * 1.4, subDist)) * 0.38;
	// Bright background stars that stretch into dramatic Einstein arcs when they pass near the lens axis.
	vec2 starCell = floor(s * grid * 1.8);
	vec2 starOff = fract(s * grid * 1.8) - (0.2 + 0.6 * hash2(starCell + vec2(3.7, 8.2)));
	float starPick = hash(starCell + vec2(12.1, 5.4));
	float star = step(0.82, starPick) * smoothstep(0.16, 0.02, length(starOff)) * (0.6 + 0.4 * starPick);
	float region = hash(cell + vec2(1.9, 6.3));
	return vec3(max(web, subWeb), star, region);
}
`,
	glsl: `
	vec2 u = cardFace(p) - CARD * 0.5;
	float unit = 8.0 / filmScale;
	float einsteinR = mass * unit;
	float r = length(u);
	float safeR = max(r, 1e-4);
	vec2 radial = u / safeR;
	vec2 tangent = vec2(-radial.y, radial.x);

	// Schwarzschild lens equation: beta = theta - (theta_E^2 / |theta|^2) * theta.
	// Tilt shifts the distant source plane behind the lens, sweeping stars into glowing Einstein arcs.
	float deflection = (einsteinR * einsteinR) / max(r * r, einsteinR * einsteinR * 0.04);
	vec2 tiltShift = v_view.xy * parallax * unit * 1.4;
	vec2 source = u * (1.0 - deflection) - tiltShift;

	// Local Jacobian magnification scales antialiasing so lensed arcs stay crisp instead of aliasing.
	float shear = abs(1.0 + deflection);
	float aa = footprint * clamp(shear, 1.0, 6.0);
	vec3 cosmos = gravityLensCosmos(source / unit, grid, aa / unit);

	// Relativistic photon ring right around the Einstein radius and dark event horizon inside it.
	float horizonR = einsteinR * horizon;
	float outsideHorizon = smoothstep(horizonR - footprint * 2.0, horizonR + footprint * 2.5, r);
	float dPhoton = (r - einsteinR * 0.72) / max(einsteinR * 0.09, 0.02);
	float dHalo = (r - einsteinR) / max(einsteinR * 0.24, 0.04);
	float dAccretion = (r - horizonR * 1.08) / max(horizonR * 0.16, 0.02);
	float photonRing = exp(-dPhoton * dPhoton) * ringGlow;
	float einsteinHalo = exp(-dHalo * dHalo) * 0.55;
	float accretion = exp(-dAccretion * dAccretion) * 0.9 * ringGlow;

	// Subtle orbital shear ripples outside the horizon.
	float angle = atan(u.y, u.x);
	float tidal = 0.5 + 0.5 * sin(angle * 6.0 + log(safeR / einsteinR + 0.15) * 8.0 - dot(v_view.xy, vec2(4.0, 3.0)));
	float arcBoost = clamp(cosmos.x + cosmos.y * 1.5, 0.0, 1.0);

	// Grooves wrap tangentially around the gravity well, following spacetime shear.
	groove = normalize(mix(tangent, radial, clamp(cosmos.x * 0.35, 0.0, 0.35)) + 1e-4);
	// Smooth continuous seed avoids rectangular grid-cell flash seams across the lensed cosmos.
	seed = fract(0.15 + einsteinHalo * 0.42 + tidal * 0.16 + 0.08 * sin(source.x / unit * 1.4) * cos(source.y / unit * 1.4));
	vivid = clamp((0.4 + 0.6 * max(arcBoost, max(einsteinHalo, photonRing))) * outsideHorizon, 0.0, 1.0);
	copper = clamp((cosmos.x * 0.92 + einsteinHalo * 0.78 + tidal * 0.16) * outsideHorizon, 0.0, 1.0);
	copperPad = clamp((cosmos.y * 1.25 + photonRing + accretion) * outsideHorizon, 0.0, 1.0);
	// Paint the event horizon shadow cleanly with own so no aliased high-deflection speckles leak inside.
	own = vec4(vec3(0.02, 0.02, 0.04), 1.0 - outsideHorizon);
	ownFlash = 0.0;
	shade = mix(0.05, 0.56 + 0.44 * max(arcBoost, einsteinHalo), outsideHorizon);
	cellSize = unit / max(grid, 0.5);
`
});
