// Node only: read the plate fonts shipped in this package's fonts/ folder from disk, never over the network.
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAMEPLATE_FONTS } from './geometry.js';

const FILES = new Set(Object.values(NAMEPLATE_FONTS));
const isFontDir = (dir: string) => existsSync(join(dir, 'licenses')) && existsSync(join(dir, 'lobster.woff'));

let cached: string | undefined;

/**
 * Absolute path of the package's fonts/ folder. Found next to this module (dist/ or src/lib/), or, when a
 * bundler has inlined this module elsewhere, through the installed package in node_modules.
 */
export function fontDir(): string {
	if (cached) return cached;
	const here = dirname(fileURLToPath(import.meta.url));
	const candidates = [join(here, '..', 'fonts'), join(here, '..', '..', 'fonts')];
	try {
		const pkg = createRequire(import.meta.url).resolve('@joyautomation/nameplate/package.json');
		candidates.push(join(dirname(pkg), 'fonts'));
	} catch {
		// not resolvable from here: rely on the paths next to this module
	}
	const dir = candidates.find(isFontDir);
	if (!dir) throw new Error(`nameplate fonts not found in ${candidates.join(', ')}`);
	return (cached = dir);
}

/** Path of one font file. Only the files in NAMEPLATE_FONTS, so no caller can read a file of its choosing. */
export function fontPath(file: string): string {
	if (!FILES.has(file)) throw new Error(`not a nameplate font: ${file}`);
	return join(fontDir(), file);
}

const toArrayBuffer = (buf: Buffer) =>
	buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;

/** The bytes of a font file (a value of NAMEPLATE_FONTS), ready for opentype.parse. */
export async function readFontFile(file: string): Promise<ArrayBuffer> {
	return toArrayBuffer(await readFile(fontPath(file)));
}

export function readFontFileSync(file: string): ArrayBuffer {
	return toArrayBuffer(readFileSync(fontPath(file)));
}
