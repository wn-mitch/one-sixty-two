import {
 CURRENT_REPLAY_SCHEMA_VERSION,
 MAX_SEASON_YEAR,
 MIN_SEASON_YEAR,
 MODEL_VERSION,
 SLOTS,
 type ReplaySchemaVersion,
 type Slot
} from './types.ts';
import { theme as themeOf, type Uniqueness } from './themes.ts';

export interface DraftRulePolicy {
 schemaVersion: ReplaySchemaVersion;
 /** What the roster may hold only once besides the athlete: a franchise, except on themes that need double-ups. */
 unique: Uniqueness;
 slots: readonly Slot[];
 minYear: number;
 maxYear: number;
 modelVersion: typeof MODEL_VERSION;
 /** Extra franchise packs per draft a pending roll may add before the player chooses one of them. */
 extraPacks: number;
 /**
  * Jackpot packs: `guaranteed` of the draft's rolls (seeded positions) are jackpots, and every other
  * roll or added pack is one with probability `chance`. Each deals `size` distinct players across open
  * slots, drawing from each slot's best `shortlist` remaining players. `pool` is where they draw from: the
  * gems (`Manifest.jackpot`), or on Mendoza Line the worst cards (`Manifest.bust`), which makes them bust packs.
  */
 jackpots: { guaranteed: number; chance: number; size: number; shortlist: number; pool: 'gem' | 'bust' };
}

const CURRENT_RULE_POLICY: DraftRulePolicy = {
 schemaVersion: CURRENT_REPLAY_SCHEMA_VERSION,
 unique: 'franchise',
 slots: SLOTS,
 minYear: MIN_SEASON_YEAR,
 maxYear: MAX_SEASON_YEAR,
 modelVersion: MODEL_VERSION,
 extraPacks: 2,
 jackpots: { guaranteed: 2, chance: 0.2, size: 6, shortlist: 8, pool: 'gem' }
};

/** The draft rules, with an event daily's theme applied over them. */
export function draftRules(schemaVersion: ReplaySchemaVersion, theme?: string): DraftRulePolicy {
 if (schemaVersion !== CURRENT_REPLAY_SCHEMA_VERSION) throw new Error('Saved draft is incompatible');
 if (theme === undefined) return CURRENT_RULE_POLICY;
 const { unique = 'franchise', jackpots } = themeOf(theme);
 return { ...CURRENT_RULE_POLICY, unique, jackpots: { ...CURRENT_RULE_POLICY.jackpots, ...jackpots } };
}
