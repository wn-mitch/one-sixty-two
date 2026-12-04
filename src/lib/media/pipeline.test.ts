import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { digest } from '../../../scripts/media/cache.ts';
import { prepareImage } from '../../../scripts/media/images.ts';
import { packageGeneratedAssets, stageBuildAssets } from '../../../scripts/package-assets.ts';
import { generateMedia } from '../../../scripts/media/compile.ts';
import { canonicalJSON } from '../../../scripts/data/compile.ts';
import { selectPhoto, selectTeamPhoto, validateMedia } from './client.ts';
import { auditMedia } from '../../../scripts/media/audit.ts';
import { writeResearch } from '../../../scripts/media/research.ts';
import type { ResearchContext } from '../../../scripts/media/research.ts';
import { parse } from 'csv-parse/sync';
import type { ApprovedPhotoReview, DirectTeamLogoSource, TeamSourceRegistry, TeamPhotoReview } from '../../../scripts/media/types.ts';
import type { AcquiredTables } from '../../../scripts/data/acquire.ts';

let root: string;
const exec = promisify(execFile);
const sourceUrl = 'https://example.invalid/synthetic.ppm';
// Distinct halves let the test detect both wrong crop coordinates and reuse of an uncropped derivative.
const source = Buffer.concat([Buffer.from('P6\n80 40\n255\n'), Buffer.from(Array.from({ length: 80 * 40 }, (_, i) => i % 80 < 40 ? [255, 0, 0] : [0, 0, 255]).flat())]);
const metadata = { sourceId: 'archive:synthetic', pageId: 0, title: 'Synthetic photographic extract', width: 8000, height: 4000, mime: 'image/png', downloadUrl: sourceUrl, sourceUrl: 'https://example.invalid/source', dateOriginal: 'Uploaded 2025', license: 'CC0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', credit: 'Synthetic archive' };
const crop = { x: .5, y: 0, width: .5, height: 1 };
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'portrait-pipeline-')); await mkdir(join(root, 'downloads'));
	const key = digest(sourceUrl); await writeFile(join(root, 'downloads', `${key}.bin`), source);
	await writeFile(join(root, 'downloads', `${key}.json`), JSON.stringify({ url: sourceUrl, checksum: digest(source), length: source.length }));
	vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Compilation must not perform discovery or online acquisition in this test'); }));
});
afterEach(async () => { vi.unstubAllGlobals(); await rm(root, { recursive: true, force: true }); });

function review(id = 'archive:synthetic'): ApprovedPhotoReview {
	const snapshot = { ...metadata, sourceId: id };
	return { playerId: 'synthetic01', sourceId: id, status: 'approved', metadata: snapshot, captureDate: { kind: 'exact', year: 1988 }, captureEvidenceUrl: metadata.sourceUrl,
		uniform: 'minor', context: 'playing', crop, notes: 'Synthetic review of underlying photographic work and individual crop', visualReview: true,
		rights: { kind: 'reproduction', underlyingRightsUrl: metadata.sourceUrl },
		evidence: { identityUrl: metadata.sourceUrl, uniformUrl: metadata.sourceUrl, contextUrl: metadata.sourceUrl, rightsUrl: metadata.sourceUrl, rightsBasis: 'Archive releases the underlying photographic work', sourceChecksum: digest(source), snapshotChecksum: digest(canonicalJSON(snapshot)) } };
}

describe('reviewed image acquisition and offline compilation', () => {
	it('compiles reviewed group photographs offline with pinned rights and distinct credits', async () => {
		const franchises = Array.from({ length: 30 }, (_, i) => ({ id: `T${i}`, name: `Synthetic Club ${i}` }));
		const { playerId: _playerId, ...sourceReview } = review();
		const team: TeamPhotoReview = { ...sourceReview, franchiseId: 'T0', caption: 'Synthetic club in uniform', crop: undefined };
		const input = { dataManifest: { dataVersion: 'synthetic', candidates: [], franchises }, tables: { People: [], Batting: [], Pitching: [] } as unknown as AcquiredTables,
			teamSources: Object.fromEntries(franchises.map(team => [team.id, { name: team.name, color: '#123456', current: null, historical: [] }])), playerSources: {}, reviewedPlayerPhotos: {}, atmosphereSources: [], teamPhotoReviews: [team], cacheDir: root, outputDir: join(root, 'published'), offline: true, log: () => {} };
		const { manifest } = await generateMedia(input);
		validateMedia(manifest, manifest.version);
		const photo = selectTeamPhoto(manifest, 'T0', 2025)!;
		expect(photo).toMatchObject({ subject: 'team', width: 80, height: 40, year: 1988, review: 'approved' });
		const framing = { sourceId: photo.sourceId!, sourceChecksum: photo.evidence!.sourceChecksum,
			derivativeChecksum: photo.url.split('/').at(-1)!.replace('.webp', ''), subtype: 'team-group' as const,
			subjectBounds: { x: 0, y: 0, width: 1, height: 1 }, focalPoint: { x: .5, y: .5 },
			fit: { mode: 'contain' as const, position: { x: .5, y: .5 } } };
		const framed = await generateMedia({ ...input, photoFraming: { schemaVersion: 1, entries: [framing] } });
		validateMedia(framed.manifest, framed.manifest.version);
		expect(selectTeamPhoto(framed.manifest, 'T0', 2025)?.framing).toEqual({ ...framing, schemaVersion: 1 });
		expect(framed.manifest.version).not.toBe(manifest.version);
		expect(await readFile(join(root, 'published', manifest.version, 'NOTICE.txt'), 'utf8')).toContain('T0 1988 team photo');
		expect((await generateMedia(input)).manifest.version).toBe(manifest.version);
		input.teamPhotoReviews[0] = { ...team, evidence: { ...team.evidence, sourceChecksum: '0'.repeat(64) } };
		await expect(generateMedia(input)).rejects.toThrow('bytes changed');
	});
	it('packages current, rollback and referenced media without staging generated assets through Vite', async () => {
		const versions = ['a', 'b', 'c', 'd'].map(letter => letter.repeat(64));
		const media = join(root, 'static/media');
		for (const version of versions) {
			await mkdir(join(media, version), { recursive: true });
			await writeFile(join(media, version, 'manifest.json'), JSON.stringify({ version, teams: {}, players: {},
				...(version === versions[0] ? { photo: `/media/${versions[2]}/portrait.webp` } : {}) }));
		}
		for (const [i, name] of ['current', 'previous'].entries()) await writeFile(join(media, `${name}.json`), JSON.stringify({ version: versions[i], manifestUrl: `/media/${versions[i]}/manifest.json` }));
		await writeFile(join(media, versions[3], 'manifest.json'), 'local archive');
		for (const section of ['data', 'rankings', 'fonts']) {
			await mkdir(join(root, 'static', section, 'v1'), { recursive: true });
			await writeFile(join(root, 'static', section, 'v1', 'file.json'), section);
		}
		const staged = await stageBuildAssets(root);
		expect(await readFile(join(staged, 'fonts/v1/file.json'), 'utf8')).toBe('fonts');
		for (const section of ['data', 'rankings', 'media']) await expect(readFile(join(staged, section, 'v1/file.json'))).rejects.toMatchObject({ code: 'ENOENT' });
		await expect(readFile(join(staged, 'media/current.json'))).rejects.toMatchObject({ code: 'ENOENT' });

		const output = join(root, '.svelte-kit/cloudflare');
		await mkdir(join(output, 'media', versions[3]), { recursive: true });
		await writeFile(join(output, 'media', versions[3], 'manifest.json'), 'stale package');
		expect(await packageGeneratedAssets(root)).toBe(1);
		for (const version of versions.slice(0, 3)) expect(await readFile(join(output, 'media', version, 'manifest.json'), 'utf8')).toContain(version);
		await expect(readFile(join(output, 'media', versions[3], 'manifest.json'))).rejects.toMatchObject({ code: 'ENOENT' });
		// The game's image index is written for a rollback version published before it existed.
		expect(JSON.parse(await readFile(join(output, 'media', versions[1], 'client.json'), 'utf8')).version).toBe(versions[1]);
		expect(JSON.parse(await readFile(join(output, 'media/current.json'), 'utf8')).version).toBe(versions[0]);
		for (const section of ['data', 'rankings']) expect(await readFile(join(output, section, 'v1/file.json'), 'utf8')).toBe(section);
		expect(await readFile(join(media, versions[3], 'manifest.json'), 'utf8')).toBe('local archive');

		await writeFile(join(media, 'previous.json'), JSON.stringify({ version: '../unsafe', manifestUrl: '/media/../unsafe/manifest.json' }));
		await expect(stageBuildAssets(root)).rejects.toThrow('Invalid previous');
		await expect(packageGeneratedAssets(root)).rejects.toThrow('Invalid previous');
		expect(await readFile(join(output, 'media', versions[1], 'manifest.json'), 'utf8')).toContain(versions[1]);
	});
	it('reports every individual selection and requires review of every removed source', async () => {
		const photo = { url: '/media/example/image.webp', width: 80, height: 40, year: 1996, sourceUrl: metadata.sourceUrl, sourceId: 'archive:first', license: 'CC0', licenseUrl: metadata.licenseUrl, credit: metadata.credit };
		const baseline = { schemaVersion: 2, version: 'baseline', dataVersion: 'synthetic-data', players: { synthetic01: { name: 'Example Athlete', firstYear: 1996, lastYear: 1996, photos: [photo, { ...photo, sourceId: 'archive:second' }] } } };
		await mkdir(join(root, 'static/media/baseline'), { recursive: true });
		await mkdir(join(root, 'audit'));
		await writeFile(join(root, 'static/media/baseline/manifest.json'), JSON.stringify(baseline));
		await writeFile(join(root, 'audit/baseline-pointer.json'), JSON.stringify({ manifestUrl: '/media/baseline/manifest.json' }));
		const identity = { playerId: 'synthetic01', bbrefId: 'synthetic01', name: 'Example Athlete', firstYear: 1996, lastYear: 1996 };
		const context = { root, cacheDir: root, data: { dataVersion: 'synthetic-data', candidates: [
			{ playerId: 'synthetic01', seasonId: 'synthetic01:1996:AL:AAA', franchiseId: 'AAA' },
			{ playerId: 'bullpen', seasonId: 'bullpen:1996:AL:AAA', franchiseId: 'AAA', eligibleSlots: ['BP'] }
		] }, media: { ...baseline, version: 'current', players: { synthetic01: { ...baseline.players.synthetic01, photos: [] } } }, identities: [identity], aliases: new Map(),
			reviews: [{ playerId: 'synthetic01', sourceId: 'archive:first', status: 'rejected', reason: 'Verified namesake', evidenceUrl: metadata.sourceUrl }] } as unknown as ResearchContext;
		await writeResearch(context, { schemaVersion: 1, playerId: identity.playerId, name: identity.name, dataVersion: 'synthetic-data', candidates: [], searches: {
			commons: { status: 'blocked', reason: 'Provider said "try again", query incomplete', queries: ['Example Athlete'], attempted: true, updatedAt: '2026-01-01' }
		} });
		const first = await auditMedia(context);
		expect(first.totalSelections).toBe(1);
		expect(first.losses).toEqual([{ seasonId: 'synthetic01:1996:AL:AAA', playerId: identity.playerId, explained: false, reasons: ['Verified namesake'] }]);
		context.reviews.push({ ...context.reviews[0], sourceId: 'archive:second' });
		const second = await auditMedia(context);
		expect(second.losses).toEqual([{ seasonId: 'synthetic01:1996:AL:AAA', playerId: identity.playerId, explained: true, reasons: ['Verified namesake', 'Verified namesake'] }]);
		const rows = parse(await readFile(join(root, 'audit/players.csv'), 'utf8'), { columns: true }) as Array<{ blockers: string }>;
		expect(rows[0].blockers).toContain('Provider said "try again", query incomplete');
		// A completed search with rejected leads must still explain the blank in the summary CSV.
		expect(rows[0].blockers).toContain('rejected: Verified namesake');
		expect(rows[0].blockers).not.toContain('no candidate discovered');
		// Legacy manifests can lack IDs and use a different encoding of the file URL.
		await writeFile(join(root, 'static/media/baseline/manifest.json'), JSON.stringify({ ...baseline,
			players: { synthetic01: { ...baseline.players.synthetic01, photos: [{ ...photo, sourceId: undefined,
				sourceUrl: 'http://commons.wikimedia.org/wiki/File:Example_Athlete%2C_uniform.jpg?utm_source=archive' }] } } }));
		await writeResearch(context, { schemaVersion: 1, playerId: identity.playerId, name: identity.name, dataVersion: 'synthetic-data', searches: {},
			candidates: [{ sourceId: 'archive:first', provider: 'commons', title: 'Example Athlete, uniform.jpg',
				sourceUrl: 'https://commons.wikimedia.org/?curid=123',
				metadata: { ...metadata, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Example_Athlete,_uniform.jpg' }, via: ['cached identity/category'] }] });
		expect((await auditMedia(context)).losses).toEqual([{ seasonId: 'synthetic01:1996:AL:AAA', playerId: identity.playerId, explained: true, reasons: ['Verified namesake'] }]);
		const selections = parse(await readFile(join(root, 'audit/selections.csv'), 'utf8'), { columns: true });
		expect(selections).toHaveLength(1);
		expect(selections[0]).toMatchObject({ playerId: identity.playerId, franchiseId: 'AAA', year: '1996', before: 'true', after: 'false', tier: '6' });
	});
	it('uses decoded dimensions, never upscales, invalidates changed crops and pins source bytes', async () => {
		const assetDir = join(root, 'assets');
		const pinnedMetadata = { ...metadata, pinSourceChecksum: digest(source) };
		const full = await prepareImage(pinnedMetadata, root, assetDir, true, 384, undefined, digest(source));
		const cropped = await prepareImage(metadata, root, assetDir, true, 384, crop, digest(source));
		expect([full.width, full.height]).toEqual([80, 40]); expect([cropped.width, cropped.height]).toEqual([40, 40]);
		expect(full.sourceChecksum).toBe(digest(source));
		expect(cropped.filename).not.toBe(full.filename);
		const { stdout } = await exec('magick', [join(assetDir, cropped.filename), '-format', '%[fx:mean.r] %[fx:mean.b]', 'info:']);
		const [red, blue] = stdout.trim().split(/\s+/).map(Number); expect(red).toBeLessThan(.05); expect(blue).toBeGreaterThan(.95);
		expect((await prepareImage(metadata, root, assetDir, true, 384, crop, digest(source))).filename).toBe(cropped.filename);
		await expect(prepareImage(metadata, root, assetDir, true, 384, crop, '0'.repeat(64))).rejects.toThrow('bytes changed');
		await expect(prepareImage(pinnedMetadata, root, assetDir, true, 384, undefined, '0'.repeat(64))).rejects.toThrow('bytes changed');
	});
	it('keeps direct club marks distinct and refuses changed source bytes', async () => {
		const alternateUrl = 'https://example.invalid/alternate.ppm';
		const alternate = Buffer.concat([Buffer.from('P6\n40 80\n255\n'), source.subarray(Buffer.byteLength('P6\n80 40\n255\n'))]);
		const alternateKey = digest(alternateUrl);
		await writeFile(join(root, 'downloads', `${alternateKey}.bin`), alternate);
		await writeFile(join(root, 'downloads', `${alternateKey}.json`), JSON.stringify({ url: alternateUrl, checksum: digest(alternate), length: alternate.length }));
		const franchises = Array.from({ length: 30 }, (_, i) => ({ id: `T${i}`, name: `Synthetic Club ${i}` }));
		const teamSources: TeamSourceRegistry = Object.fromEntries(franchises.map(team => [team.id, { name: team.name, color: '#123456', current: null, historical: [] }]));
		const direct: DirectTeamLogoSource = { source: 'direct', url: sourceUrl, sourceUrl: metadata.sourceUrl,
			license: 'Copyrighted identification artwork; permission not established', licenseUrl: 'https://example.invalid/rights', credit: 'Example rights holder', checksum: digest(source) };
		teamSources.T0.current = direct;
		teamSources.T1.current = { ...direct, url: alternateUrl, checksum: digest(alternate) };
		const input = { dataManifest: { dataVersion: 'synthetic-data', candidates: [], franchises },
			tables: { People: [], Batting: [], Pitching: [] } as unknown as AcquiredTables,
			teamSources, playerSources: {}, reviewedPlayerPhotos: {}, atmosphereSources: [],
			cacheDir: root, outputDir: join(root, 'published'), offline: true, log: () => {} };
		const generated = await generateMedia(input);
		validateMedia(generated.manifest, generated.manifest.version);
		expect([generated.manifest.teams.T0.logo?.width, generated.manifest.teams.T0.logo?.height]).toEqual([80, 40]);
		expect([generated.manifest.teams.T1.logo?.width, generated.manifest.teams.T1.logo?.height]).toEqual([40, 80]);
		const originalUrl = generated.manifest.teams.T0.logo!.url;
		const key = digest(sourceUrl);
		await writeFile(join(root, 'downloads', `${key}.bin`), alternate);
		await writeFile(join(root, 'downloads', `${key}.json`), JSON.stringify({ url: sourceUrl, checksum: digest(alternate), length: alternate.length }));
		await expect(generateMedia(input)).rejects.toThrow('bytes changed');
		const originalFile = join(root, 'published', generated.manifest.version, originalUrl.split('/').at(-1)!);
		const { stdout } = await exec('magick', ['identify', '-format', '%wx%h', originalFile]);
		expect(stdout).toBe('80x40');
	});
	it('publishes reviewed pre-debut crops and same-year alternatives reproducibly without broad searches', async () => {
		const first = review(), second = { ...review('archive:alternative'), uniform: 'mlb' as const, franchiseId: 'AAA' };
		const franchises = Array.from({ length: 30 }, (_, i) => ({ id: i ? `T${i}` : 'AAA', name: `Synthetic Club ${i}` }));
		const input = { dataManifest: { dataVersion: 'synthetic-data', candidates: [{ playerId: 'synthetic01', seasonId: 'synthetic01:1996:AL:AAA', franchiseId: 'AAA' }], franchises },
			tables: { People: [{ playerID: 'synthetic01', nameFirst: 'Example', nameLast: 'Athlete', bbrefID: 'synthetic01' }], Batting: [{ playerID: 'synthetic01', yearID: '1996' }], Pitching: [] } as unknown as AcquiredTables,
			teamSources: Object.fromEntries(franchises.map(team => [team.id, { name: team.name, color: '#123456', current: null, historical: [] }])), playerSources: {}, reviewedPlayerPhotos: {}, photoReviews: [first, second], atmosphereSources: [], cacheDir: root, outputDir: join(root, 'published'), offline: true, log: () => {} };
		const generated = await generateMedia(input); validateMedia(generated.manifest, generated.manifest.version);
		expect(generated.manifest.players.synthetic01.photos).toHaveLength(2);
		expect(selectPhoto(generated.manifest, 'synthetic01', 1996, 'AAA')?.sourceId).toBe(second.sourceId);
		const originalVersion = generated.manifest.version;
		expect((await generateMedia(input)).manifest.version).toBe(originalVersion);
		const blocked = await generateMedia({ ...input, photoReviews: [{ playerId: first.playerId, sourceId: first.sourceId,
			status: 'blocked', reason: 'Underlying publication rights need evidence', evidenceUrl: metadata.sourceUrl }] });
		expect(selectPhoto(blocked.manifest, first.playerId, 1996, 'AAA')).toBeNull();
		const asset = generated.manifest.players.synthetic01.photos[0]; const bytes = await readFile(join(root, 'published', originalVersion, asset.url.split('/').at(-1)!));
		expect(asset.url).toContain(digest(bytes));
		input.photoReviews[0] = { ...first, crop: { x: 0, y: 0, width: .5, height: 1 } };
		expect((await generateMedia(input)).manifest.version).not.toBe(originalVersion);
		expect(await readFile(join(root, 'published', originalVersion, 'manifest.json'), 'utf8')).toContain(originalVersion);
	});
});
