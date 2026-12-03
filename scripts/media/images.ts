import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { canonicalJSON } from '../data/compile.ts';
import { cachedBytes, digest, fetchCachedBytes } from './cache.ts';
import type { CommonsMetadata, PreparedAsset } from './types.ts';
import type { PhotoCrop } from '../../src/lib/media/types.ts';
import { isPhotoCrop } from '../../src/lib/media/photo-policy.ts';

const execFileAsync = promisify(execFile);
export const IMAGE_PIPELINE_VERSION = 'commons-thumb-webp-v2';

/**
 * The derivatives of the last shipped media build, by `shippedKey`, so a cleared `.cache/media` reuses them
 * instead of downloading every source again. Only a build on the same `IMAGE_PIPELINE_VERSION` may supply them.
 */
export type ShippedAssets = Map<string, { path: string; width: number; height: number }>;

/** One derivative: its source page, size limit and crop, and the source bytes it was pinned to, if any. */
export function shippedKey(sourceUrl: string, maxDimension: number, crop: PhotoCrop | undefined, sourceChecksum: string | undefined): string {
	return canonicalJSON([sourceUrl, maxDimension, crop ?? null, sourceChecksum ?? null]);
}

interface OptimizedMetadata {
	checksum: string;
	width: number;
	height: number;
	sourceChecksum: string;
}

async function readOptimized(
	path: string,
	metadataPath: string,
	sourceChecksum: string,
	maxDimension: number
): Promise<{ bytes: Buffer; width: number; height: number } | null> {
	try {
		const [bytes, metadataBytes] = await Promise.all([readFile(path), readFile(metadataPath)]);
		const metadata = JSON.parse(metadataBytes.toString('utf8')) as OptimizedMetadata;
		if (
			!Number.isInteger(metadata.width) ||
			!Number.isInteger(metadata.height) ||
			metadata.sourceChecksum !== sourceChecksum ||
			metadata.checksum !== digest(bytes) ||
			metadata.width < 1 ||
			metadata.height < 1 ||
			metadata.width > maxDimension ||
			metadata.height > maxDimension
		) return null;
		return { bytes, width: metadata.width, height: metadata.height };
	} catch {
		return null;
	}
}

export async function prepareImage(
	metadata: CommonsMetadata,
	cacheDir: string,
	assetDirectory: string,
	offline: boolean,
	maxDimension = 384,
	crop?: PhotoCrop,
	expectedChecksum?: string,
	shipped?: ShippedAssets
): Promise<PreparedAsset> {
	if (!Number.isInteger(maxDimension) || maxDimension < 1 || maxDimension > 4096) {
		throw new Error(`Invalid image maximum dimension: ${maxDimension}`);
	}
	const reused = shipped && !await cachedBytes(cacheDir, metadata.downloadUrl)
		? await reuseShipped(shipped.get(shippedKey(metadata.sourceUrl, maxDimension, crop, expectedChecksum)), metadata, assetDirectory, expectedChecksum)
		: null;
	if (reused) return reused;
	const sourceBytes = await fetchCachedBytes(cacheDir, metadata.downloadUrl, offline);
	const sourceChecksum = digest(sourceBytes);
	if (expectedChecksum && sourceChecksum !== expectedChecksum) throw new Error(`Reviewed image bytes changed for ${metadata.sourceId ?? metadata.pageId}`);
	if (crop && !isPhotoCrop(crop)) throw new Error('Invalid reviewed photo crop');
	const key = digest(`${IMAGE_PIPELINE_VERSION}\0${maxDimension}\0${metadata.downloadUrl}\0${sourceChecksum}${crop ? `\0crop-v1:${canonicalJSON(crop)}` : ''}`);
	const optimizedDirectory = join(cacheDir, 'optimized');
	const optimizedPath = join(optimizedDirectory, `${key}.webp`);
	const optimizedMetadataPath = join(optimizedDirectory, `${key}.json`);
	let optimized = await readOptimized(optimizedPath, optimizedMetadataPath, sourceChecksum, maxDimension);
	if (!optimized) {
		await mkdir(optimizedDirectory, { recursive: true });
		const temporaryInput = join(optimizedDirectory, `.${key}.${randomUUID()}.input`);
		const temporaryOutput = join(optimizedDirectory, `.${key}.${randomUUID()}.webp`);
		try {
			await writeFile(temporaryInput, sourceBytes);
			// Read the auto-oriented decoded dimensions: provider thumbnail dimensions can be inaccurate.
			const cropArguments: string[] = [];
			if (crop) {
				const { stdout: dimensions } = await execFileAsync('magick', [temporaryInput, '-auto-orient', '-format', '%w %h', 'info:'], { timeout: 10_000 });
				const [w, h] = dimensions.trim().split(/\s+/).map(Number);
				if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) throw new Error('Invalid source dimensions for crop');
				const x = Math.floor(crop.x * w), y = Math.floor(crop.y * h);
				const width = Math.max(1, Math.min(w - x, Math.round(crop.width * w)));
				const height = Math.max(1, Math.min(h - y, Math.round(crop.height * h)));
				cropArguments.push('-crop', `${width}x${height}+${x}+${y}`, '+repage');
			}
			await execFileAsync('magick', [
				'-limit', 'memory', '256MiB',
				'-limit', 'map', '512MiB',
				'-limit', 'disk', '1GiB',
				temporaryInput,
				'-auto-orient',
				...cropArguments,
				'-strip',
				'-thumbnail', `${maxDimension}x${maxDimension}>`,
				'-define', 'webp:method=6',
				'-quality', '82',
				temporaryOutput
			], { timeout: 60_000, maxBuffer: 1024 * 1024 });
			const { stdout } = await execFileAsync('magick', ['identify', '-format', '%w %h', temporaryOutput], { timeout: 10_000 });
			const [width, height] = stdout.trim().split(/\s+/).map(Number);
			if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > maxDimension || height > maxDimension) {
				throw new Error(`Image optimizer produced invalid dimensions for Commons page ${metadata.pageId}`);
			}
			const bytes = await readFile(temporaryOutput);
			const details: OptimizedMetadata = { checksum: digest(bytes), width, height, sourceChecksum };
			const temporaryMetadata = `${optimizedMetadataPath}.${randomUUID()}.tmp`;
			await rename(temporaryOutput, optimizedPath);
			await writeFile(temporaryMetadata, `${canonicalJSON(details)}\n`);
			await rename(temporaryMetadata, optimizedMetadataPath);
			optimized = { bytes, width, height };
		} catch (error) {
			throw new Error(`Unable to optimize Commons image page ${metadata.pageId}`, { cause: error });
		} finally {
			await Promise.all([
				rm(temporaryInput, { force: true }),
				rm(temporaryOutput, { force: true })
			]);
		}
	}
	if (!optimized) throw new Error(`Image optimizer did not produce output for Commons page ${metadata.pageId}`);
	const filename = `${digest(optimized.bytes)}.webp`;
	await mkdir(assetDirectory, { recursive: true });
	await copyFile(optimizedPath, join(assetDirectory, filename));
	return preparedAsset(metadata, filename, optimized, sourceChecksum);
}

/** A shipped derivative whose content still matches its content-addressed name; null when there is none to reuse. */
async function reuseShipped(
	asset: { path: string; width: number; height: number } | undefined,
	metadata: CommonsMetadata,
	assetDirectory: string,
	sourceChecksum: string | undefined
): Promise<PreparedAsset | null> {
	if (!asset) return null;
	const bytes = await readFile(asset.path).catch(() => null);
	const filename = `${bytes ? digest(bytes) : ''}.webp`;
	if (!bytes || !asset.path.endsWith(`/${filename}`)) return null;
	await mkdir(assetDirectory, { recursive: true });
	await writeFile(join(assetDirectory, filename), bytes);
	return preparedAsset(metadata, filename, asset, sourceChecksum ?? '');
}

function preparedAsset(metadata: CommonsMetadata, filename: string, size: { width: number; height: number }, sourceChecksum: string): PreparedAsset {
	return {
		filename,
		url: filename,
		width: size.width,
		height: size.height,
		sourceUrl: metadata.sourceUrl,
		license: metadata.license ?? '',
		licenseUrl: metadata.licenseUrl ?? '',
		credit: metadata.credit ?? '',
		...(metadata.pinSourceChecksum ? { sourceChecksum } : {})
	};
}
