import { defineFilm } from './film.ts';

/**
 * Caustics: optical light webs focused through rippling crystal onto holographic foil. Overlapping refracted
 * cellular ridges converge into razor-sharp filaments and blazing triple-junction focal cusps that drift gently
 * and shift with depth parallax as the card tilts.
 */
export default defineFilm({
	name: 'caustics',
	animated: true,
	ground: 0.36,
	params: {
		density: { value: 0.28, min: 0.08, max: 0.8, step: 0.01, note: 'Size of the caustic web; higher packs finer cells.' },
		sharpness: { value: 3.8, min: 1.5, max: 8, step: 0.1, note: 'How tightly light focuses into bright filaments.' },
		drift: { value: 0.18, min: 0, max: 1, step: 0.01, note: 'Speed of the gentle refractive ripple.' },
		refract: { value: 1.2, min: 0, max: 3, step: 0.05, note: 'How strongly the wave field bends the caustic web.' },
		parallax: { value: 1.4, min: 0, max: 4, step: 0.05, note: 'Depth separation between upper and lower caustic layers under tilt.' }
	},
	helpers: `
// Evaluates one animated Voronoi-ridge caustic layer.
// Returns x = edge ridge intensity (0..1), y = triple-junction cusp intensity (0..1), z = tangent angle.
vec3 causticLayer(vec2 q, float t, float sharp) {
	vec2 base = floor(q);
	vec2 bestVec = vec2(0.0);
	vec2 secondVec = vec2(0.0);
	float d1 = 1e6;
	float d2 = 1e6;
	float d3 = 1e6;
	for (int j = -1; j <= 1; j++) {
		for (int i = -1; i <= 1; i++) {
			vec2 cell = base + vec2(float(i), float(j));
			vec2 rnd = hash2(cell + vec2(2.3, 7.9));
			vec2 anim = 0.5 + 0.36 * sin(t + 6.2831853 * rnd + vec2(0.0, 1.5707963));
			vec2 diff = cell + anim - q;
			float d = length(diff);
			if (d < d1) {
				d3 = d2;
				d2 = d1;
				secondVec = bestVec;
				d1 = d;
				bestVec = diff;
			} else if (d < d2) {
				d3 = d2;
				d2 = d;
				secondVec = diff;
			} else if (d < d3) {
				d3 = d;
			}
		}
	}
	// Perpendicular distance to the Voronoi bisector between nearest and second-nearest sites.
	vec2 mid = 0.5 * (bestVec + secondVec);
	vec2 dir = normalize(secondVec - bestVec + 1e-5);
	float edgeDist = abs(dot(mid, dir));
	float filament = pow(clamp(1.0 - edgeDist * 1.45, 0.0, 1.0), sharp);
	// Triple-junction focal cusps occur where the three nearest sites are nearly equidistant.
	float cusp = pow(clamp(1.0 - (d3 - d1) * 1.6, 0.0, 1.0), sharp * 0.9);
	float tangentAngle = atan(dir.x, -dir.y);
	return vec3(filament, cusp, tangentAngle);
}
`,
	glsl: `
	float rate = filmScale * density;
	vec2 q = (p - v_view.zw) * rate;
	float t = u_time * drift * 3.0;
	// Refractive wave warp bends the straight bisectors into organic optical ribbons.
	vec2 warp = vec2(
		sin(q.y * 1.7 + t * 0.6) + 0.5 * cos(q.x * 2.3 - t * 0.45),
		cos(q.x * 1.5 - t * 0.55) + 0.5 * sin(q.y * 2.1 + t * 0.5)
	) * 0.16 * refract;
	vec2 upper = q + warp + v_view.xy * parallax * 0.35;
	vec2 lower = q * 1.38 - warp * 0.7 - v_view.xy * parallax * 0.55 + vec2(3.7, 5.1);

	vec3 c1 = causticLayer(upper, t, sharpness);
	vec3 c2 = causticLayer(lower, -t * 0.78 + 1.9, sharpness * 0.9);

	float web = clamp(c1.x + c2.x * 0.68 + c1.x * c2.x * 0.9, 0.0, 1.0);
	float cusps = clamp(c1.y * 1.15 + c2.y * 0.7 + c1.x * c2.x * 1.1, 0.0, 1.0);

	// Smoothly blend groove direction across overlapping caustic ribbons so intersections never show hard seams.
	vec2 g1 = vec2(cos(c1.z), sin(c1.z)) * (0.15 + c1.x);
	vec2 g2 = vec2(cos(c2.z), sin(c2.z)) * (0.12 + c2.x * 0.72);
	groove = normalize(g1 + g2 + vec2(1e-4, 0.0));
	seed = fract(0.18 + web * 0.35 + 0.12 * sin(upper.x * 0.9 + lower.y * 0.7));
	vivid = mix(0.24, 1.0, clamp(web * 1.2, 0.0, 1.0));
	copper = clamp(web * 1.15, 0.0, 1.0);
	copperPad = clamp(cusps, 0.0, 1.0);
	shade = mix(0.28, 1.05, smoothstep(0.0, 0.65, web));
	cellSize = 0.85 / rate;
`
});
