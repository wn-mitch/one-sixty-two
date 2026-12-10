import { json } from '@sveltejs/kit';
import { SCHEMA_VERSION } from '#lib/storage/migrations.ts';

/** The device schema this release migrates saves to; `just deploy` refuses to ship a release below it. */
export const prerender = true;

export const GET = () => json({ schema: SCHEMA_VERSION });
