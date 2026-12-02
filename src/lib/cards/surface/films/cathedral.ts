import { defineFilm } from './film.ts';

/**
 * Cathedral: a Gothic rose window of leaded stained glass and stone tracery. Concentric tiers of pointed
 * lancet petals and trefoil cusps radiate from a central medallion; each glass pane carries its own crystal
 * facet angle and chromatic seed inside crisp dark lead came lines.
 */
export default defineFilm({
	name: 'cathedral',
	ground: 0.24,
	params: {
		petals: { value: 12, min: 6, max: 24, step: 2, note: 'Radial stained-glass petals around the rose window.' },
		tiers: { value: 3, min: 1, max: 6, step: 1, note: 'Concentric lancet rings radiating from the centre.' },
		lead: { value: 0.045, min: 0.015, max: 0.12, step: 0.005, note: 'Thickness of the dark leaded came tracery.' },
		spin: { value: 0, min: -3.14159, max: 3.14159, step: 0.01, note: 'Rotates the rose window, in radians.' },
		facet: { value: 0.7, min: 0, max: 1.5, step: 0.05, note: 'Bevelled jewel-cut fire inside each stained-glass pane.' }
	},
	glsl: `
	vec2 u = cardFace(p) - CARD * 0.5;
	float unit = 2.15 * 8.0 / filmScale;
	vec2 q = u / unit;
	float ca = cos(spin);
	float sa = sin(spin);
	q = mat2(ca, -sa, sa, ca) * q;

	float r = length(q);
	float theta = atan(q.y, q.x);
	float px = footprint / unit;

	// Concentric rose tiers: inner medallion, then pointed lancet rings that double petal count in outer bands.
	float tierFloat = r * tiers;
	float tierIdx = floor(tierFloat);
	float tierFrac = fract(tierFloat);
	float ringPetals = tierIdx < 0.5 ? max(petals * 0.5, 4.0) : tierIdx < 1.5 ? petals : petals * 2.0;
	float sectorSpan = 6.2831853 / ringPetals;
	float sectorIdx = floor((theta + 3.14159265) / sectorSpan);
	float sectorLocal = (fract((theta + 3.14159265) / sectorSpan) - 0.5) * sectorSpan;

	// Pointed Gothic arch crown: bends the outer boundary of each petal into an ogee/lancet peak.
	float normAng = abs(sectorLocal) / (sectorSpan * 0.5);
	float archCrown = 1.0 - 0.28 * pow(normAng, 1.35);
	float archDist = abs(tierFrac - archCrown) / max(tiers, 1.0);
	float ringDist = min(tierFrac, 1.0 - tierFrac) / max(tiers, 1.0);
	// Radial spoke distance in Euclidean units (scales with r so spokes stay uniform thickness).
	float spokeDist = abs(sectorLocal) * r;
	float spokeEdge = abs(0.5 * sectorSpan - abs(sectorLocal)) * r;

	// Rosebud oculus nestled inside each lancet head; the lower mullion stops cleanly at the oculus rim.
	vec2 petalLocal = vec2(sectorLocal * r, (tierFrac - 0.56) / max(tiers, 1.0));
	float oculusDist = length(petalLocal);
	float rosetteR = 0.22 / max(tiers, 1.0);
	float foilDist = abs(oculusDist - rosetteR);
	float mullionDist = (tierFrac < 0.56 && oculusDist > rosetteR) ? spokeDist : 1.0;

	float came = min(min(min(ringDist, archDist), min(spokeEdge, mullionDist)), foilDist);
	float leadHalf = lead * 0.5 / max(tiers * 0.45, 0.8);
	float isLead = 1.0 - smoothstep(leadHalf - px, leadHalf + px, came);
	// Crisp gold catch-bevel flanking the dark lead came.
	float bevelLine = (1.0 - smoothstep(leadHalf * 1.1, leadHalf * 2.4 + px * 1.5, came)) * (1.0 - isLead);

	// Distinct pane identity per tier, sector, and region; keep the oculus one unbroken circular jewel.
	bool inOculus = oculusDist < rosetteR;
	float subPane = inOculus ? 4.0 : (tierFrac > archCrown ? 2.0 : (sectorLocal > 0.0 ? 1.0 : 0.0));
	float paneHash = hash(vec2(sectorIdx + subPane * 13.7, tierIdx * 7.3 + ringPetals));
	float grooveAngle = paneHash * 6.2831853 + theta * 0.5 + facet * (tierFrac - 0.5) * 1.4;

	// Subtle jewel bevel shading toward each pane's centre.
	float paneDepth = smoothstep(leadHalf, leadHalf + 0.08 / max(tiers, 1.0), came);
	float jewelHighlight = pow(clamp(1.0 - length(petalLocal) / max(rosetteR * 2.2, 0.05), 0.0, 1.0), 2.0) * facet;

	groove = vec2(cos(grooveAngle), sin(grooveAngle));
	seed = isLead > 0.5 ? -1.0 : fract(paneHash * 0.85 + tierIdx * 0.19);
	vivid = mix(0.65 + 0.35 * paneDepth, 0.05, isLead);
	copper = clamp((1.0 - isLead) * (0.72 + 0.28 * paneDepth), 0.0, 1.0);
	copperPad = clamp(bevelLine * 0.85 + jewelHighlight * (1.0 - isLead) * 0.45, 0.0, 1.0);
	// Dark architectural lead came gives stained-glass contrast.
	shade = mix(0.75 + 0.25 * paneDepth + jewelHighlight * 0.2, 0.14, isLead);
	cellSize = unit / max(tiers * 2.0, 2.0);
`
});
