export interface WarRankingSource {
	name: string;
	url: string;
	licenceUrl: string;
	licenceText: string;
	commit: string;
	description: string;
}

import type { FinishCuts } from '../cards/finish.ts';

export interface WarSeasonRanking {
	battingWAR162: number | null;
	pitchingWAR162: number | null;
}

export interface WarRankings {
	schemaVersion: 1;
	dataVersion: string;
	rankingVersion: string;
	source: WarRankingSource;
	seasons: Record<string, WarSeasonRanking>;
	/** The WAR/162 at which each role's cards reach silver, gold and Gem, from the draft card table. */
	finishCuts: FinishCuts;
	coverage: {
		candidates: number;
		batting: number;
		pitching: number;
		missing: number;
	};
}

export interface WarRankingsPointer {
	schemaVersion: 1;
	dataVersion: string;
	rankingVersion: string;
	manifestUrl: string;
}
