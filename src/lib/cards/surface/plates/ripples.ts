import { definePlate } from './plate.ts';

/**
 * Ripples: liquid mercury wave interference. Three off-center concentric wave trains superpose across the
 * whole card face into sweeping, asymmetric metallic crests and troughs.
 */
export default definePlate({
	name: 'ripples',
	feature: 0.16,
	gain: 0.45,
	params: {
		waves: { value: 2.8, min: 0.8, max: 7, step: 0.1, note: 'Wave rings per card unit.' },
		damping: { value: 0.16, min: 0, max: 0.6, step: 0.01, note: 'How quickly each wave train softens away from its source.' },
		spread: { value: 1.4, min: 0.4, max: 2.6, step: 0.05, note: 'Distance between the interfering wave centres.' },
		phase: { value: 0, min: 0, max: 6.28318, step: 0.05, note: 'Shifts the wave crests across the card.' }
	},
	helpers: `
float rippleWave(vec2 u, vec2 src, float freq, float damping, float phase) {
	float r = length(u - src);
	return cos(r * freq - phase) * exp(-r * damping);
}
`,
	height: `
	vec2 u = p - CARD * 0.5 * scale * plateScale;
	float freq = waves * 6.2831853;
	vec2 s1 = vec2(-0.72, -0.88) * spread;
	vec2 s2 = vec2(0.84, 0.24) * spread;
	vec2 s3 = vec2(-0.22, 1.05) * spread;
	float w = rippleWave(u, s1, freq, damping, phase)
		+ rippleWave(u, s2, freq * 1.04, damping, phase + 1.1)
		+ rippleWave(u, s3, freq * 0.96, damping, phase + 2.3);
	return 0.5 + 0.18 * w;
`
});
