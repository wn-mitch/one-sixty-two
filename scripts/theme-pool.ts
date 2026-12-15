// Writes one event theme's draft rules and allowed seasons as JSON for the native draft port
// (`engine draft-spread --theme FILE`), so engine-cli applies the same theme as the browser without
// porting each theme's filter. Usage: node scripts/theme-pool.ts <theme-id> > theme.json
import { readFileSync } from 'node:fs';
import { draftRules } from '../src/lib/game/rules.ts';
import { isTheme, themeAllows, themeIds } from '../src/lib/game/themes.ts';
import { CURRENT_REPLAY_SCHEMA_VERSION, type Manifest } from '../src/lib/game/types.ts';

const id = process.argv[2];
if (!isTheme(id)) throw new Error(`Unknown theme ${id ?? ''}. Built themes: ${themeIds().join(', ')}`);
const pointer = JSON.parse(readFileSync('static/data/current.json', 'utf8')) as { manifestUrl: string };
const manifest = JSON.parse(readFileSync(`static${pointer.manifestUrl}`, 'utf8')) as Manifest;
const policy = draftRules(CURRENT_REPLAY_SCHEMA_VERSION, id);
const flags = themeAllows(manifest, id);
process.stdout.write(`${JSON.stringify({
	theme: id,
	dataVersion: manifest.dataVersion,
	unique: policy.unique,
	jackpots: policy.jackpots,
	allowed: flags ? manifest.candidates.filter((_, index) => flags[index]).map(candidate => candidate.seasonId) : null
})}\n`);
