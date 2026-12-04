import { createHash, randomUUID } from 'node:crypto';
import { readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join, normalize, sep } from 'node:path';
import type { MediaManifest, MediaPointer } from '../src/lib/media/types.ts';
import { clientMedia, clientMediaUrl, validateMedia } from '../src/lib/media/client.ts';
import { acquireTables, CHECKSUMS, SOURCE_COMMIT } from './data/acquire.ts';
import { canonicalJSON } from './data/compile.ts';
import { atomicWrite, digest } from './media/cache.ts';
import { generateMedia } from './media/compile.ts';
import { IMAGE_PIPELINE_VERSION, shippedKey, type ShippedAssets } from './media/images.ts';
import type { AtmosphereSourceRegistry, DataManifest, DataPointer, PhotoReview, PlayerSourceRegistry, ReviewedPlayerPhotos, TeamSourceRegistry, TeamPhotoReview } from './media/types.ts';

const args = new Set(process.argv.slice(2));
for (const argument of args) {
	if (argument !== '--offline') throw new Error(`Unknown media preparation option: ${argument}`);
}
const offline = args.has('--offline');
const root = process.cwd();
const cacheDir = join(root, '.cache', 'media');
const outputDir = join(root, 'static', 'media');

async function readJson<T>(path: string, label: string): Promise<T> {
	try {
		return JSON.parse(await readFile(path, 'utf8')) as T;
	} catch (error) {
		throw new Error(`Unable to read ${label} at ${path}`, { cause: error });
	}
}
/**
 * What produced the shipped media version. It sits beside `current.json` in `static/media`, not in `.cache`, so
 * clearing the download cache does not force a rebuild of unchanged media, nor the download of unchanged images.
 */
interface PreparedCache {
	compilerHash: string;
	dataVersion: string;
	version: string;
	manifestChecksum: string;
	imagePipeline: string;
}
const preparedPath = join(outputDir, 'prepared.json');

async function compilerFingerprint(dataManifestPath: string): Promise<string> {
	const hash = createHash('sha256')
		.update(SOURCE_COMMIT)
		.update(canonicalJSON(CHECKSUMS))
		.update(await readFile(dataManifestPath));
	const mediaFiles = (await readdir(join(root, 'scripts', 'media')))
		.filter((name) => name.endsWith('.ts') || name.endsWith('.json'))
		.sort();
	for (const path of [
		join(root, 'scripts', 'prepare-media.ts'),
		join(root, 'src', 'lib', 'media', 'types.ts'),
		join(root, 'src', 'lib', 'media', 'client.ts'),
		join(root, 'src', 'lib', 'media', 'photo-policy.ts'),
		join(root, 'src', 'lib', 'media', 'framing.ts'),
		...mediaFiles.map((name) => join(root, 'scripts', 'media', name))
	]) hash.update(path).update(await readFile(path));
	return hash.digest('hex');
}

async function canReusePrepared(compilerHash: string, dataVersion: string): Promise<boolean> {
	try {
		const prepared = await readJson<PreparedCache>(preparedPath, 'prepared media record');
		if (prepared.compilerHash !== compilerHash || prepared.dataVersion !== dataVersion) return false;
		const pointer = await readJson<MediaPointer>(join(outputDir, 'current.json'), 'generated media pointer');
		if (pointer.schemaVersion !== 3 || pointer.version !== prepared.version || pointer.manifestUrl !== `/media/${prepared.version}/manifest.json`) return false;
		const manifest = await readJson<MediaManifest>(join(outputDir, prepared.version, 'manifest.json'), 'generated media manifest');
		validateMedia(manifest, prepared.version);
		if (manifest.dataVersion !== dataVersion || digest(canonicalJSON(manifest)) !== prepared.manifestChecksum) return false;
		const urls = [
			...Object.values(manifest.teams).flatMap((team) => [team.logo?.url, ...team.historical.map((logo) => logo.url), ...(team.photos ?? []).map(photo => photo.url)]),
			...Object.values(manifest.players).flatMap((player) => player.photos.map((photo) => photo.url)),
			...Object.values(manifest.atmosphere).map((photo) => photo.url)
		].filter((url): url is string => Boolean(url));
		for (const url of new Set(urls)) {
			const expectedPrefix = `/media/${prepared.version}/`;
			if (!url.startsWith(expectedPrefix) || !/^[0-9a-f]{64}\.webp$/.test(basename(url))) return false;
			const filename = basename(url);
			if (digest(await readFile(join(outputDir, prepared.version, filename))) !== filename.replace(/\.webp$/, '')) return false;
		}
		return true;
	} catch {
		return false;
	}
}


const dataPointer = await readJson<DataPointer>(join(root, 'static', 'data', 'current.json'), 'current statistical data pointer');
if (dataPointer.schemaVersion !== 1 || !dataPointer.dataVersion || !dataPointer.manifestUrl.startsWith('/data/')) {
	throw new Error('Current statistical data pointer is incompatible with statistical schema 1');
}
const relativeManifest = normalize(dataPointer.manifestUrl.replace(/^\//, ''));
if (relativeManifest.startsWith(`..${sep}`) || relativeManifest.includes(`${sep}..${sep}`)) {
	throw new Error('Current statistical manifest URL escapes the static directory');
}
const dataManifestPath = join(root, 'static', relativeManifest);
const dataManifest = await readJson<DataManifest>(dataManifestPath, 'current statistical manifest');
if (dataManifest.dataVersion !== dataPointer.dataVersion || !Array.isArray(dataManifest.candidates) || !Array.isArray(dataManifest.franchises)) {
	throw new Error('Current statistical manifest does not match its pointer');
}
const compilerHash = await compilerFingerprint(dataManifestPath);
/** Writes the game's image index (the manifest without review provenance) beside the full manifest. */
async function writeClientIndex(manifest: MediaManifest): Promise<void> {
	const index = clientMedia(manifest);
	validateMedia(index, manifest.version, { provenance: false });
	await atomicWrite(join(root, 'static', clientMediaUrl(manifest.version).replace(/^\//, '')), `${canonicalJSON(index)}\n`);
}

if (!offline && await canReusePrepared(compilerHash, dataManifest.dataVersion)) {
	const prepared = await readJson<PreparedCache>(preparedPath, 'prepared media record');
	await writeClientIndex(await readJson<MediaManifest>(join(outputDir, prepared.version, 'manifest.json'), 'generated media manifest'));
	console.log(`[media] Reusing verified generated media for statistical data ${dataManifest.dataVersion}`);
	process.exit(0);
}
/** The current shipped version's derivatives, when the same image pipeline made them. */
async function shippedAssets(): Promise<ShippedAssets> {
	const shipped: ShippedAssets = new Map();
	try {
		const prepared = await readJson<PreparedCache>(preparedPath, 'prepared media record');
		if (prepared.imagePipeline !== IMAGE_PIPELINE_VERSION) return shipped;
		const manifest = await readJson<MediaManifest>(join(outputDir, prepared.version, 'manifest.json'), 'shipped media manifest');
		type Shipped = { url: string; width: number; height: number; sourceUrl: string; sourceChecksum?: string; crop?: import('../src/lib/media/types.ts').PhotoCrop; evidence?: { sourceChecksum: string } };
		const add = (asset: Shipped | null | undefined, maxDimension: number) => {
			if (!asset) return;
			shipped.set(shippedKey(asset.sourceUrl, maxDimension, asset.crop, asset.evidence?.sourceChecksum ?? asset.sourceChecksum),
				{ path: join(outputDir, asset.url.replace(/^\/media\//, '')), width: asset.width, height: asset.height });
		};
		for (const team of Object.values(manifest.teams)) {
			for (const logo of [team.logo, ...team.historical]) add(logo as Shipped | null, 384);
			for (const photo of team.photos ?? []) add(photo as Shipped, 1280);
		}
		for (const player of Object.values(manifest.players)) for (const photo of player.photos) add(photo as Shipped, 384);
		for (const photo of Object.values(manifest.atmosphere)) add(photo as Shipped, 1280);
	} catch {
		// No shipped record yet: every image comes from the cache or its source.
	}
	return shipped;
}

const teamSources = await readJson<TeamSourceRegistry>(join(root, 'scripts', 'media', 'team-sources.json'), 'team media source registry');
const playerSources = await readJson<PlayerSourceRegistry>(join(root, 'scripts', 'media', 'player-sources.json'), 'curated player photo source registry');
const reviewedPlayerPhotos = await readJson<ReviewedPlayerPhotos>(join(root, 'scripts', 'media', 'reviewed-player-photos.json'), 'reviewed portrait inventory');
const photoReviews = await readJson<PhotoReview[]>(join(root, 'scripts', 'media', 'photo-reviews.json'), 'photo classification reviews');
const teamPhotoReviews = await readJson<TeamPhotoReview[]>(join(root, 'scripts', 'media', 'team-photo-reviews.json'), 'team photo reviews');
const atmosphereSources = await readJson<AtmosphereSourceRegistry>(join(root, 'scripts', 'media', 'atmosphere-sources.json'), 'atmosphere source registry');
const tables = await acquireTables(offline);
const photoFraming = await readJson<import('../src/lib/media/types.ts').PhotoFramingRegistry>(join(root, 'scripts', 'media', 'photo-framing.json'), 'photo framing registry');
const generated = await generateMedia({
	dataManifest,
	tables,
	teamSources,
	playerSources,
	reviewedPlayerPhotos,
	photoReviews,
	photoFraming,
	teamPhotoReviews,
	atmosphereSources,
	cacheDir,
	outputDir,
	offline,
	shipped: await shippedAssets(),
	log: (message) => console.log(`[media] ${message}`)
});
const pointer: MediaPointer = {
	schemaVersion: 3,
	version: generated.manifest.version,
	manifestUrl: `/media/${generated.manifest.version}/manifest.json`
};
validateMedia(generated.manifest, generated.manifest.version);
await writeClientIndex(generated.manifest);
try {
	const previous = JSON.parse(await readFile(join(outputDir, 'current.json'), 'utf8')) as MediaPointer;
	if (previous.version !== pointer.version) await atomicWrite(join(outputDir, 'previous.json'), `${canonicalJSON(previous)}\n`);
} catch (error) {
	if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
const temporaryPointer = join(outputDir, `.current-${randomUUID()}.json`);
await writeFile(temporaryPointer, `${canonicalJSON(pointer)}\n`);
try {
	await rename(temporaryPointer, join(outputDir, 'current.json'));
} catch (error) {
	await rm(temporaryPointer, { force: true }).catch(() => undefined);
	throw error;
}
const preparedCache: PreparedCache = {
	compilerHash,
	dataVersion: generated.manifest.dataVersion,
	version: generated.manifest.version,
	manifestChecksum: digest(canonicalJSON(generated.manifest)),
	imagePipeline: IMAGE_PIPELINE_VERSION
};
await atomicWrite(preparedPath, `${canonicalJSON(preparedCache)}\n`);
console.log(
	`[media] Prepared ${generated.manifest.diagnostics.playersWithPhotos}/${generated.manifest.diagnostics.playersSearched} player portraits, ` +
	`${generated.manifest.diagnostics.logos} current logos, ${generated.manifest.diagnostics.historicalLogos} historical logos, ` +
	`and ${generated.manifest.diagnostics.atmospherePhotos} atmosphere photos: ${generated.manifest.version}`
);
console.log(`[media] Exclusions ${canonicalJSON(generated.exclusions)}`);
console.log('[media] Published approved sources; run media:discover and media:audit to research remaining gaps.');
