import { HITTER_SLOTS, POSITIONS, type Candidate, type Manifest, type PlayerBio, type TeamRecord } from './types.ts';
import type { DraftRulePolicy } from './rules.ts';

/**
 * The themes a day's event daily can play under (`design/daily/themes.md`). A theme narrows the seasons
 * a draft can deal, loosens what must be unique on the roster when that narrowed pool needs double-ups,
 * and can change the jackpot packs. A replay stores its theme id, so adding one never changes a past day.
 */

/**
 * What a roster may hold only once besides the athlete: a franchise (Classic), a franchise-decade pack
 * (the same franchise twice from different decades), or nothing more (any pack may repeat).
 */
export type Uniqueness = 'franchise' | 'pack' | 'player';

/** A season as a theme reads it: the candidate plus its season ID's year, league and team. */
export interface ThemeSeason extends Candidate {
	year: number;
	league: string;
	team: TeamSeason;
	hitter: boolean;
	pitcher: boolean;
	gem: boolean;
	/** The player's biography and the team-season's record; absent only for data the source lacks. */
	bio?: PlayerBio;
	record?: TeamRecord;
}

export interface Theme {
	name: string;
	summary: string;
	unique?: Uniqueness;
	jackpots?: Partial<DraftRulePolicy['jackpots']>;
	allows?: (season: ThemeSeason) => boolean;
	/** Changes only what cards show while drafting (Blindfolded); the rules are untouched. */
	blind?: true;
}

/** A theme with variants counts once in the day's pick; the same seed then picks the variant (`id:variant`). */
interface ThemeFamily {
	variants: readonly string[];
	theme: (variant: string) => Theme;
	/** Sets the variant from the day instead of the seed (Birthday Month's month). */
	variantFor?: (date: string) => string;
}

export interface TeamSeason { city: string; name: string; region: string }

type Era = [from: number, to: number, city: string, name: string];
const ALL = [0, 9999] as const;

/** Each Lahman team code in the pool: its city and nickname that season, and its state or province. */
const TEAMS: Record<string, { region: string; eras: Era[] }> = {
	ANA: { region: 'CA', eras: [[...ALL, 'Anaheim', 'Angels']] },
	ARI: { region: 'AZ', eras: [[...ALL, 'Arizona', 'Diamondbacks']] },
	ATH: { region: 'CA', eras: [[...ALL, 'Sacramento', 'Athletics']] },
	ATL: { region: 'GA', eras: [[...ALL, 'Atlanta', 'Braves']] },
	BAL: { region: 'MD', eras: [[...ALL, 'Baltimore', 'Orioles']] },
	BOS: { region: 'MA', eras: [[...ALL, 'Boston', 'Red Sox']] },
	BRO: { region: 'NY', eras: [[...ALL, 'Brooklyn', 'Dodgers']] },
	BSN: { region: 'MA', eras: [[...ALL, 'Boston', 'Braves']] },
	CAL: { region: 'CA', eras: [[...ALL, 'California', 'Angels']] },
	CHA: { region: 'IL', eras: [[...ALL, 'Chicago', 'White Sox']] },
	CHN: { region: 'IL', eras: [[...ALL, 'Chicago', 'Cubs']] },
	CIN: { region: 'OH', eras: [[...ALL, 'Cincinnati', 'Reds']] },
	CLE: { region: 'OH', eras: [[0, 2021, 'Cleveland', 'Indians'], [2022, 9999, 'Cleveland', 'Guardians']] },
	COL: { region: 'CO', eras: [[...ALL, 'Colorado', 'Rockies']] },
	DET: { region: 'MI', eras: [[...ALL, 'Detroit', 'Tigers']] },
	FLO: { region: 'FL', eras: [[...ALL, 'Florida', 'Marlins']] },
	HOU: { region: 'TX', eras: [[0, 1964, 'Houston', 'Colt .45s'], [1965, 9999, 'Houston', 'Astros']] },
	KC1: { region: 'MO', eras: [[...ALL, 'Kansas City', 'Athletics']] },
	KCA: { region: 'MO', eras: [[...ALL, 'Kansas City', 'Royals']] },
	LAA: { region: 'CA', eras: [[...ALL, 'Los Angeles', 'Angels']] },
	LAN: { region: 'CA', eras: [[...ALL, 'Los Angeles', 'Dodgers']] },
	MIA: { region: 'FL', eras: [[...ALL, 'Miami', 'Marlins']] },
	MIL: { region: 'WI', eras: [[...ALL, 'Milwaukee', 'Brewers']] },
	ML1: { region: 'WI', eras: [[...ALL, 'Milwaukee', 'Braves']] },
	ML4: { region: 'WI', eras: [[...ALL, 'Milwaukee', 'Brewers']] },
	MIN: { region: 'MN', eras: [[...ALL, 'Minnesota', 'Twins']] },
	MON: { region: 'QC', eras: [[...ALL, 'Montreal', 'Expos']] },
	NY1: { region: 'NY', eras: [[...ALL, 'New York', 'Giants']] },
	NYA: { region: 'NY', eras: [[...ALL, 'New York', 'Yankees']] },
	NYN: { region: 'NY', eras: [[...ALL, 'New York', 'Mets']] },
	OAK: { region: 'CA', eras: [[...ALL, 'Oakland', 'Athletics']] },
	PHA: { region: 'PA', eras: [[...ALL, 'Philadelphia', 'Athletics']] },
	PHI: { region: 'PA', eras: [[...ALL, 'Philadelphia', 'Phillies']] },
	PIT: { region: 'PA', eras: [[...ALL, 'Pittsburgh', 'Pirates']] },
	SDN: { region: 'CA', eras: [[...ALL, 'San Diego', 'Padres']] },
	SE1: { region: 'WA', eras: [[...ALL, 'Seattle', 'Pilots']] },
	SEA: { region: 'WA', eras: [[...ALL, 'Seattle', 'Mariners']] },
	SFN: { region: 'CA', eras: [[...ALL, 'San Francisco', 'Giants']] },
	SLA: { region: 'MO', eras: [[...ALL, 'St. Louis', 'Browns']] },
	SLN: { region: 'MO', eras: [[...ALL, 'St. Louis', 'Cardinals']] },
	TBA: { region: 'FL', eras: [[0, 2007, 'Tampa Bay', 'Devil Rays'], [2008, 9999, 'Tampa Bay', 'Rays']] },
	TEX: { region: 'TX', eras: [[...ALL, 'Texas', 'Rangers']] },
	TOR: { region: 'ON', eras: [[...ALL, 'Toronto', 'Blue Jays']] },
	WAS: { region: 'DC', eras: [[...ALL, 'Washington', 'Nationals']] },
	WS1: { region: 'DC', eras: [[...ALL, 'Washington', 'Senators']] },
	WS2: { region: 'DC', eras: [[...ALL, 'Washington', 'Senators']] }
};

/** States and provinces with an ocean shore; the Gulf counts, the Great Lakes do not, and Ontario reaches Hudson Bay. */
const COASTAL = new Set(['CA', 'WA', 'NY', 'MA', 'MD', 'GA', 'FL', 'TX', 'ON', 'QC']);
const PACIFIC = new Set(['CA', 'WA']);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020] as const;
const FRANCHISES: Record<string, string> = {
	ANA: 'Angels', ARI: 'Diamondbacks', ATL: 'Braves', BAL: 'Orioles', BOS: 'Red Sox', CHC: 'Cubs', CHW: 'White Sox', CIN: 'Reds',
	CLE: 'Guardians', COL: 'Rockies', DET: 'Tigers', FLA: 'Marlins', HOU: 'Astros', KCR: 'Royals', LAD: 'Dodgers', MIL: 'Brewers',
	MIN: 'Twins', NYM: 'Mets', NYY: 'Yankees', OAK: 'Athletics', PHI: 'Phillies', PIT: 'Pirates', SDP: 'Padres', SEA: 'Mariners',
	SFG: 'Giants', STL: 'Cardinals', TBD: 'Rays', TEX: 'Rangers', TOR: 'Blue Jays', WSN: 'Nationals'
};
const RIVALS: Record<string, [string, string]> = { 'NYY-BOS': ['NYY', 'BOS'], 'LAD-SFG': ['LAD', 'SFG'], 'CHC-STL': ['CHC', 'STL'] };

const named = (...names: string[]) => {
	const set = new Set(names);
	return (season: ThemeSeason) => set.has(season.team.name);
};
const franchises = (...ids: string[]) => {
	const set = new Set(ids);
	return (season: ThemeSeason) => set.has(season.franchiseId);
};
const decadeLabel = (decade: string) => `${decade}s`;

const THEMES: Record<string, Theme | ThemeFamily> = {
	'loaded-slots': {
		name: 'Loaded Slots',
		summary: 'Every pack is a jackpot.',
		jackpots: { guaranteed: 0, chance: 1 }
	},
	'farm-system': {
		name: 'Farm System',
		summary: 'No jackpot packs today. Every pack is a franchise.',
		jackpots: { guaranteed: 0, chance: 0 }
	},
	'short-stack': {
		name: 'Short Stack',
		summary: 'Jackpot packs deal three players instead of six.',
		jackpots: { size: 3 }
	},
	'no-gems': {
		name: 'No Gems Allowed',
		summary: 'Gem seasons are off the board, and no jackpots roll.',
		jackpots: { guaranteed: 0, chance: 0 },
		allows: season => !season.gem
	},
	versatile: {
		name: 'Versatile',
		summary: 'Hitters must play two or more positions in the field. Any pitcher is fine.',
		allows: season => !season.hitter || season.eligibleSlots.filter(slot => FIELD.has(slot)).length >= 2
	},
	'report-card': {
		name: 'Report Card',
		summary: 'Only teams whose city or name starts with A, B, C, D or F.',
		allows: season => [season.team.city, season.team.name].some(word => 'ABCDF'.includes(word[0]))
	},
	'animal-kingdom': {
		name: 'Animal Kingdom',
		summary: 'Birds, cats, bears, fish and snakes: Cardinals, Orioles, Blue Jays, Tigers, Cubs, Marlins, Rays and Diamondbacks.',
		unique: 'pack',
		allows: named('Cardinals', 'Orioles', 'Blue Jays', 'Tigers', 'Cubs', 'Marlins', 'Devil Rays', 'Rays', 'Diamondbacks')
	},
	circuit: {
		variants: ['AL', 'NL'],
		theme: league => ({
			name: league === 'AL' ? 'Junior Circuit' : 'Senior Circuit',
			summary: `${league === 'AL' ? 'American' : 'National'} League seasons only, by the league that team played in that year.`,
			unique: 'pack',
			allows: season => season.league === league
		})
	},
	'time-capsule': {
		variants: DECADES.map(String),
		theme: decade => ({
			name: `Time Capsule: the ${decadeLabel(decade)}`,
			summary: `Every pack comes from the ${decadeLabel(decade)}.`,
			// The 1950s had sixteen clubs, exactly one per roster slot, so that decade's packs may repeat.
			unique: decade === '1950' ? 'player' : 'franchise',
			allows: season => season.decade === Number(decade)
		})
	},
	'original-sixteen': {
		name: 'Original Sixteen',
		summary: 'Only the sixteen franchises that were playing in 1901.',
		unique: 'pack',
		allows: franchises('ATL', 'BAL', 'BOS', 'CHC', 'CHW', 'CIN', 'CLE', 'DET', 'LAD', 'MIN', 'NYY', 'OAK', 'PHI', 'PIT', 'SFG', 'STL')
	},
	'expansion-draft': {
		name: 'Expansion Draft',
		summary: 'Only franchises born in 1961 or later.',
		unique: 'pack',
		allows: franchises('ANA', 'ARI', 'COL', 'FLA', 'HOU', 'KCR', 'MIL', 'NYM', 'SDP', 'SEA', 'TBD', 'TEX', 'TOR', 'WSN')
	},
	'moving-vans': {
		name: 'Moving Vans',
		summary: 'Only franchises that relocated: Braves, Athletics, Dodgers, Giants, Orioles, Twins, Rangers, Brewers and Nationals.',
		unique: 'pack',
		allows: franchises('ATL', 'OAK', 'LAD', 'SFG', 'BAL', 'MIN', 'TEX', 'MIL', 'WSN')
	},
	'west-coast-swing': {
		name: 'West Coast Swing',
		summary: 'Only seasons played in the Pacific time zone.',
		unique: 'pack',
		allows: season => PACIFIC.has(season.team.region)
	},
	'coast-or-toast': {
		name: 'Coast or Toast',
		summary: 'Only seasons played in a state or province on the ocean. The Great Lakes don’t count.',
		allows: season => COASTAL.has(season.team.region)
	},
	landlubber: {
		name: 'Landlubber',
		summary: 'Only seasons played in a state with no ocean shore.',
		allows: season => !COASTAL.has(season.team.region)
	},
	'jobs-draft': {
		name: 'Jobs Draft',
		summary: 'Everyone has a day job: Guardians, Royals, Brewers and Pirates only.',
		unique: 'pack',
		// Cleveland counts in every era; the Guardians name only started in 2022.
		allows: season => season.franchiseId === 'CLE' || ['Royals', 'Brewers', 'Pirates'].includes(season.team.name)
	},
	'dynasty-day': {
		variants: Object.keys(FRANCHISES).sort(),
		theme: franchise => ({
			name: `Dynasty Day: the ${FRANCHISES[franchise]}`,
			summary: `Every pack is the ${FRANCHISES[franchise]}, from any era. Packs may repeat.`,
			unique: 'player',
			allows: season => season.franchiseId === franchise
		})
	},
	'rivalry-week': {
		variants: Object.keys(RIVALS),
		theme: pair => {
			const [home, away] = RIVALS[pair];
			return {
				name: `Rivalry Week: ${FRANCHISES[home]} vs. ${FRANCHISES[away]}`,
				summary: `Only the ${FRANCHISES[home]} and the ${FRANCHISES[away]}, from any era. Packs may repeat.`,
				unique: 'player',
				allows: season => season.franchiseId === home || season.franchiseId === away
			};
		}
	},
	'throwback-night': {
		name: 'Throwback Night',
		summary: 'Only seasons under a name or city the franchise has left behind.',
		unique: 'pack',
		allows: season => THROWBACKS.has(season.seasonId.split(':')[3]) ||
			['Colt .45s', 'Devil Rays'].includes(season.team.name)
	},
	'saints-and-sinners': {
		name: 'Saints and Sinners',
		summary: 'Padres, Angels, Cardinals, Pirates and Devil Rays.',
		unique: 'pack',
		allows: named('Padres', 'Angels', 'Cardinals', 'Pirates', 'Devil Rays')
	},
	'even-steven': {
		name: 'Even Steven',
		summary: 'Only even-numbered seasons.',
		allows: season => season.year % 2 === 0
	},
	'diamonds-in-the-rough': {
		name: 'Diamonds in the Rough',
		summary: 'Base cards only: no foil, no emboss, no gems, and no jackpots.',
		jackpots: { guaranteed: 0, chance: 0 },
		allows: season => season.finish === 'base'
	},
	shiny: {
		variants: ['foil', 'emboss'],
		theme: finish => ({
			name: finish === 'foil' ? 'Silver Screen' : 'Gold Rush',
			summary: `${finish === 'foil' ? 'Silver foil' : 'Gold foil + emboss'} cards only. No gems, so no jackpots.`,
			jackpots: { guaranteed: 0, chance: 0 },
			allows: season => season.finish === finish
		})
	},
	'mendoza-line': {
		name: 'Mendoza Line',
		summary: 'Only hitters batting under .200 and pitchers with an ERA over 5.50. Jackpots are bust packs.',
		// About two qualifying hitters per pack, so a pack can repeat its franchise from another decade.
		unique: 'pack',
		jackpots: { pool: 'bust' },
		allows: season => (season.hitter && season.avg !== undefined && season.avg < 0.2) ||
			(season.pitcher && season.era !== undefined && season.era > 5.5)
	},
	'small-ball': {
		name: 'Small Ball',
		summary: 'No hitter with 20 or more home runs that season, and only pitchers with an ERA under 3.50.',
		allows: season => (season.hitter && season.hr !== undefined && season.hr < 20) ||
			(season.pitcher && season.era !== undefined && season.era < 3.5)
	},
	southpaws: {
		name: 'Southpaws',
		summary: 'Lefties only: hitters who bat left-handed (switch hitters count) and pitchers who throw left-handed.',
		allows: season => (season.hitter && (season.bio?.bats === 'L' || season.bio?.bats === 'B')) || (season.pitcher && season.bio?.throws === 'L')
	},
	'rookie-card': {
		name: 'Rookie Card',
		summary: 'Only each player’s first season in the majors.',
		allows: season => season.bio?.debut === season.year
	},
	'young-guns': {
		name: 'Young Guns',
		summary: 'Only players 24 or younger that season.',
		allows: season => { const age = seasonAge(season); return age !== null && age <= 24; }
	},
	'grey-beards': {
		name: 'Grey Beards',
		summary: 'Only players 35 or older that season.',
		allows: season => { const age = seasonAge(season); return age !== null && age >= 35; }
	},
	'hall-of-very-good': {
		name: 'Hall of Very Good',
		summary: 'No Hall of Famers.',
		allows: season => !season.bio?.hof
	},
	'alliteration-nation': {
		name: 'Alliteration Nation',
		summary: 'Only players whose first and last names share an initial, like Mickey Mantle.',
		allows: season => !!season.bio?.alliterative
	},
	'award-show': {
		name: 'Award Show',
		summary: 'Only seasons with an MVP, a Cy Young or an All-Star selection.',
		allows: season => !!season.honored
	},
	'lovable-losers': {
		name: 'Lovable Losers',
		summary: 'Only seasons from teams that finished under .500.',
		allows: season => !!season.record && season.record.w < season.record.l
	},
	postseason: {
		variants: ['champions', 'runners-up'],
		theme: variant => ({
			name: variant === 'champions' ? 'Champagne Showers' : 'Always a Bridesmaid',
			summary: variant === 'champions' ? 'Only seasons from World Series winners.' : 'Only seasons from pennant winners that lost the World Series.',
			allows: season => variant === 'champions' ? !!season.record?.ws : !!season.record?.pennant && !season.record.ws
		})
	},
	'birthday-month': {
		variants: MONTHS.map((_, index) => String(index + 1)),
		variantFor: date => String(Number(date.slice(5, 7))),
		theme: month => ({
			name: 'Birthday Month',
			summary: `Only players born in ${MONTHS[Number(month) - 1]}.`,
			allows: season => season.bio?.birthMonth === Number(month)
		})
	},
	'passport-stamp': {
		name: 'Passport Stamp',
		summary: 'Only players born outside the United States.',
		allows: season => !!season.bio?.country && season.bio.country !== 'USA'
	},
	'one-club-man': {
		name: 'One-Club Man',
		summary: 'Only retired players who spent their whole career with one franchise.',
		allows: season => !!season.bio && season.bio.franchises === 1 && season.bio.final < 2025
	},
	journeyman: {
		name: 'Journeyman',
		summary: 'Only players who suited up for six or more franchises.',
		allows: season => !!season.bio && season.bio.franchises >= 6
	},
	'bullpen-day': {
		name: 'Bullpen Day',
		summary: 'Every pitcher must have come out of the bullpen that season, starters included.',
		allows: season => !season.pitcher || (season.relief ?? 0) > 0
	},
	blindfolded: {
		name: 'Blindfolded',
		summary: 'Cards show only name, team and year while you draft. No stats, no sorting.',
		blind: true
	},
	asterisk: {
		name: 'Asterisk',
		summary: 'Only the short seasons: 1981, 1994, 1995 and 2020.',
		allows: season => SHORT_SEASONS.has(season.year)
	}
};

const FIELD = new Set<string>(POSITIONS);
const HITTING = new Set<string>(HITTER_SLOTS);
/** Team codes of old names and cities; the Colt .45s and Devil Rays share a code with today's name, so they match by name. */
const THROWBACKS = new Set(['BRO', 'NY1', 'SLA', 'BSN', 'ML1', 'PHA', 'KC1', 'WS1', 'WS2', 'SE1', 'MON', 'FLO', 'CAL', 'ANA']);
const SHORT_SEASONS = new Set([1981, 1994, 1995, 2020]);

/** A player's age that season, as of June 30 (the usual baseball age); null without a birth date. */
function seasonAge(season: ThemeSeason): number | null {
	const { birthYear, birthMonth } = season.bio ?? {};
	if (birthYear === undefined || birthMonth === undefined) return null;
	return season.year - birthYear - (birthMonth > 6 ? 1 : 0);
}

const BASES = Object.keys(THEMES).sort();

function resolve(id: string): Theme | null {
	const [base, variant, extra] = id.split(':');
	const entry = Object.prototype.hasOwnProperty.call(THEMES, base) ? THEMES[base] : undefined;
	if (!entry || extra !== undefined) return null;
	if ('variants' in entry) return variant !== undefined && entry.variants.includes(variant) ? entry.theme(variant) : null;
	return variant === undefined ? entry : null;
}

const resolved = new Map<string, Theme>();
function lookup(id: string): Theme | null {
	const cached = resolved.get(id);
	if (cached) return cached;
	const found = resolve(id);
	if (found) resolved.set(id, found);
	return found;
}

export type ThemeId = string;

export function isTheme(value: unknown): value is ThemeId {
	return typeof value === 'string' && lookup(value) !== null;
}

/** Whether a theme hides stats while drafting (Blindfolded). */
export function isBlindTheme(id: ThemeId | undefined): boolean {
	return id !== undefined && !!theme(id).blind;
}

/** Whether a theme's jackpots are bust packs (Mendoza Line). */
export function isBustTheme(id: ThemeId | undefined): boolean {
	return id !== undefined && theme(id).jackpots?.pool === 'bust';
}

/** The theme for a stored id; throws on an unknown one. */
export function theme(id: ThemeId): Theme {
	const found = lookup(id);
	if (!found) throw new Error('Unknown daily theme');
	return found;
}

/** The theme a seed picks: one of the built themes, then its variant; repeats across days are expected. */
export function themeFor(random: () => number, date: string): ThemeId {
	const base = BASES[Math.floor(random() * BASES.length)];
	const entry = THEMES[base];
	if (!('variants' in entry)) return base;
	return `${base}:${entry.variantFor ? entry.variantFor(date) : entry.variants[Math.floor(random() * entry.variants.length)]}`;
}

/** Every theme id a seed can pick, variants included. */
export function themeIds(): ThemeId[] {
	return BASES.flatMap(base => {
		const entry = THEMES[base];
		return 'variants' in entry ? entry.variants.map(variant => `${base}:${variant}`) : [base];
	});
}

function teamSeason(code: string, year: number): TeamSeason {
	const team = TEAMS[code];
	if (!team) throw new Error(`Dataset error: unknown team ${code}`);
	const era = team.eras.find(([from, to]) => year >= from && year <= to)!;
	return { city: era[2], name: era[3], region: team.region };
}

const allowed = new WeakMap<Manifest, Map<string, Uint8Array | null>>();

/** For each of the manifest's candidates, whether the theme deals it; null when the theme deals every season. */
export function themeAllows(manifest: Manifest, id: ThemeId | undefined): Uint8Array | null {
	if (id === undefined) return null;
	let byTheme = allowed.get(manifest);
	if (!byTheme) allowed.set(manifest, byTheme = new Map());
	if (!byTheme.has(id)) {
		const allows = theme(id).allows;
		let flags: Uint8Array | null = null;
		if (allows) {
			const gems = new Set(manifest.jackpot);
			flags = Uint8Array.from(manifest.candidates, candidate => {
				const [, year, league, code] = candidate.seasonId.split(':');
				return allows({
					...candidate, year: Number(year), league, team: teamSeason(code, Number(year)),
					hitter: candidate.eligibleSlots.some(slot => HITTING.has(slot)),
					pitcher: candidate.eligibleSlots.some(slot => !HITTING.has(slot) && slot !== 'BP'), gem: gems.has(candidate.seasonId),
					bio: manifest.players[candidate.playerId], record: manifest.teams[`${year}:${code}`]
				}) ? 1 : 0;
			});
		}
		byTheme.set(id, flags);
	}
	return byTheme.get(id)!;
}
