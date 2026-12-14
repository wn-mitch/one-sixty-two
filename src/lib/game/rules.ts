import {
 CURRENT_REPLAY_SCHEMA_VERSION,
 MAX_SEASON_YEAR,
 MIN_SEASON_YEAR,
 MODEL_VERSION,
 SLOTS,
 type ReplaySchemaVersion,
 type Slot
} from './types.ts';
import { isTheme, THEMES } from './themes.ts';

export interface DraftRulePolicy {
 schemaVersion: ReplaySchemaVersion;
 uniqueFranchises: true;
 slots: readonly Slot[];
 minYear: number;
 maxYear: number;
 modelVersion: typeof MODEL_VERSION;
 /** Extra franchise packs per draft a pending roll may add before the player chooses one of them. */
 extraPacks: number;
 /**
  * Jackpot packs: `guaranteed` of the draft's rolls (seeded positions) are jackpots, and every other
  * roll or added pack is one with probability `chance`. Each deals `size` distinct players across open
  * slots, drawing from each slot's best `shortlist` remaining players.
  */
 jackpots: { guaranteed: number; chance: number; size: number; shortlist: number };
}

const CURRENT_RULE_POLICY: DraftRulePolicy = {
 schemaVersion: CURRENT_REPLAY_SCHEMA_VERSION,
 uniqueFranchises: true,
 slots: SLOTS,
 minYear: MIN_SEASON_YEAR,
 maxYear: MAX_SEASON_YEAR,
 modelVersion: MODEL_VERSION,
 extraPacks: 2,
 jackpots: { guaranteed: 2, chance: 0.2, size: 6, shortlist: 8 }
};

/** The draft rules, with an event daily's theme applied over them. */
export function draftRules(schemaVersion: ReplaySchemaVersion, theme?: string): DraftRulePolicy {
 if (schemaVersion !== CURRENT_REPLAY_SCHEMA_VERSION) throw new Error('Saved draft is incompatible');
 if (theme === undefined) return CURRENT_RULE_POLICY;
 if (!isTheme(theme)) throw new Error('Unknown daily theme');
 return { ...CURRENT_RULE_POLICY, ...THEMES[theme].rules };
}
