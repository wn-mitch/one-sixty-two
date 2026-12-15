// Refuses a deploy whose device schema is older than production's: phones already migrated to the newer schema
// cannot open their saves under it (Dec 13 2026: a build from a branch missing migration 22 showed "storage is blocked").
import { SCHEMA_VERSION } from '../src/lib/storage/migrations.ts';

const origin = process.argv[2] ?? 'https://162-0.dev';
const response = await fetch(new URL('/schema.json', origin), { cache: 'no-store' });
if (response.status === 404) {
	console.warn(`[deploy] ${origin} publishes no schema version yet; deploying schema ${SCHEMA_VERSION}.`);
} else if (!response.ok) {
	throw new Error(`[deploy] Could not read production's schema version (${response.status}).`);
} else {
	const body = await response.json() as { schema?: unknown };
	const schema = body?.schema;
	if (typeof schema !== 'number' || !Number.isInteger(schema)) {
		throw new Error(`[deploy] Invalid production schema response: ${JSON.stringify(schema)}.`);
	}
	if (SCHEMA_VERSION < schema) {
		console.error(`[deploy] This build migrates device saves to schema ${SCHEMA_VERSION}, but ${origin} is already at ${schema}.`);
		console.error('[deploy] Returning players could not open their saves. Rebase onto the release that added the newer migrations.');
		process.exit(1);
	}
	console.log(`[deploy] Device schema ${SCHEMA_VERSION} (production ${schema}).`);
}
