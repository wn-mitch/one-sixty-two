import { HITTER_SLOTS, type RosterSlot } from '../game/types.ts';

export type Finish = 'base' | 'foil' | 'emboss' | 'gem';
export type FinishRole = 'hitter' | 'starter' | 'closer' | 'bullpen';

export interface FinishMaterial {
	tier: Finish;
	label: string;
	foil: boolean;
	emboss: boolean;
	gem: boolean;
	stamp: string;
	emb: string;
}

/** The roles a card's WAR is graded in; a team bullpen is always Base. */
export type GradedRole = Exclude<FinishRole, 'bullpen'>;
/** The share of a role's cards at or above silver, gold and Gem: the top half, fifth and twentieth. */
export const FINISH_SHARES = Object.freeze([0.5, 0.2, 0.05] as const);
/**
 * The WAR/162 at which each role's cards reach silver, gold and Gem. Data preparation derives them from
 * `FINISH_SHARES` and the WAR the cards print, and publishes them with the draft card table and the rankings.
 */
export type FinishCuts = Record<GradedRole, readonly [foil: number, emboss: number, gem: number]>;

/** Each role's cuts from the WAR/162 its cards print: the lowest value still inside each tier's share. */
export function finishCuts(war: Record<GradedRole, readonly number[]>): FinishCuts {
	const cuts = (role: GradedRole) => {
		const ranked = [...war[role]].sort((a, b) => b - a);
		if (!ranked.length) throw new Error(`No ${role} cards to grade finishes against`);
		return FINISH_SHARES.map(share => ranked[Math.max(0, Math.ceil(share * ranked.length) - 1)]) as [number, number, number];
	};
	return { hitter: cuts('hitter'), starter: cuts('starter'), closer: cuts('closer') };
}

export const SILVER = 'linear-gradient(115deg, #8f99a4 0%, #f4f6f8 16%, #aeb7c0 30%, #ffffff 44%, #a3adb7 58%, #e9edf1 74%, #8a949f 100%) var(--mx) var(--my) / 300% 300%';
const GOLD = 'linear-gradient(115deg, #9a6c22 0%, #f7df9a 15%, #c4953a 29%, #fff3c8 43%, #b5832d 57%, #f2d58a 73%, #8f6420 100%) var(--mx) var(--my) / 300% 300%';
export const GEMHOLO = 'linear-gradient(115deg, #ffd0ee 0%, #ffffff 9%, #8fe6ff 19%, #ffe07a 30%, #a8ffc0 41%, #e2b0ff 52%, #ffffff 62%, #ffc2a8 74%, #9fe0ff 87%, #ffd0ee 100%) var(--mx) var(--my) / 300% 300%';
/** The holo ring behind a Gem photo window; templates fall back to no ring when the light canvas draws it. */
export const GEM_RING = 'conic-gradient(from var(--ang, 200deg), #ff6fc1, #ffe27a, #8dffb0, #6fd6ff, #b48cff, #ff6fc1)';
/** The brown foil a Mendoza Line bust pack deals in, where a jackpot would show the gem holo. */
export const BUST = 'linear-gradient(115deg, #3b2412 0%, #8a5a2b 14%, #5a3818 28%, #a8743c 42%, #4a2d14 56%, #7d5026 72%, #34200f 100%) var(--mx) var(--my) / 300% 300%';
const EMB = 'calc(var(--lx) * 0.22cqw) calc(var(--ly) * 0.22cqw) 0 rgba(255,255,255,0.5), calc(var(--lx) * -0.32cqw) calc(var(--ly) * -0.32cqw) 0.18cqw rgba(0,0,0,0.5)';

export const FIN = Object.freeze({
	base: Object.freeze({ tier: 'base', label: 'Base', foil: false, emboss: false, gem: false, stamp: 'initial', emb: 'initial' }),
	foil: Object.freeze({ tier: 'foil', label: 'Foil', foil: true, emboss: false, gem: false, stamp: SILVER, emb: 'initial' }),
	emboss: Object.freeze({ tier: 'emboss', label: 'Foil + emboss', foil: true, emboss: true, gem: false, stamp: GOLD, emb: EMB }),
	gem: Object.freeze({ tier: 'gem', label: 'Gem', foil: true, emboss: true, gem: true, stamp: GEMHOLO, emb: EMB })
} satisfies Record<Finish, FinishMaterial>);

export function materialFor(finish: Finish): Readonly<FinishMaterial> {
	return FIN[finish];
}

const isHitterSlot = (slot: RosterSlot): boolean => (HITTER_SLOTS as readonly string[]).includes(slot);

/**
 * The cut set a card uses: a slotted card by its slot, an unslotted card (as a pack deals it)
 * by its eligible slots, hitting first.
 */
export function finishRoleFor(eligibleSlots: readonly RosterSlot[], slot?: RosterSlot | null, bullpen = false): FinishRole {
	if (bullpen || slot === 'BP') return 'bullpen';
	if (slot ? isHitterSlot(slot) : eligibleSlots.some(isHitterSlot)) return 'hitter';
	// A pitcher's WAR prints on the starter scale when he can start, so a swing arm grades as a starter in the bullpen too.
	if (eligibleSlots.some(value => value.startsWith('SP'))) return 'starter';
	// Every relief slot (CL, RP1–RP5) grades on the closer cut points, so a reliever keeps the finish its pack dealt.
	return slot === 'CL' || slot?.startsWith('RP') || (!slot && eligibleSlots.includes('CL')) ? 'closer' : 'starter';
}

/**
 * Selects the cosmetic card material. It intentionally has no simulation inputs
 * or side effects. A two-way individual uses the higher finite WAR value.
 */
export function finishFor(
	role: FinishRole,
	battingWar: number | null | undefined,
	pitchingWar: number | null | undefined,
	cuts: FinishCuts
): Finish {
	if (role === 'bullpen') return 'base';

	const hasBattingWar = typeof battingWar === 'number' && Number.isFinite(battingWar);
	const hasPitchingWar = typeof pitchingWar === 'number' && Number.isFinite(pitchingWar);
	if (!hasBattingWar && !hasPitchingWar) return 'base';

	const war = Math.max(hasBattingWar ? battingWar : -Infinity, hasPitchingWar ? pitchingWar : -Infinity);
	const [foil, emboss, gem] = cuts[role];
	if (war >= gem) return 'gem';
	if (war >= emboss) return 'emboss';
	return war >= foil ? 'foil' : 'base';
}
