import { createHash } from 'node:crypto';
import opentype from 'opentype.js';
import { describe, expect, it } from 'vitest';
import baseline from './baseline.json' with { type: 'json' };
import {
	MAX_WIDTH_MM,
	NAMEPLATE_FONTS,
	PRINT_RULES,
	printFit,
	resolveColor,
	resolveFontName,
	sitePlate
} from '../src/lib/index.js';
import { fontDir, fontPath, readFontFileSync } from '../src/lib/fonts.js';

// baseline.json was produced by the code this package was moved from, on made-up words. The geometry must
// stay identical: same sizes, same fit, same vertex bytes.
const font = (name: string) => opentype.parse(readFontFileSync(NAMEPLATE_FONTS[name]));

describe('site plate matches the baseline', () => {
	it.each(baseline.map((c) => [c.text, c.font, c] as const))('%s in %s', (text, fontName, c) => {
		const p = sitePlate(font(fontName), text)!;
		expect([p.siteSize.x, p.siteSize.y, p.siteSize.z].map((v) => +v.toFixed(3))).toEqual(c.site);
		expect(p.tooWide).toBe(c.tooWide);
		const pos = p.mesh.getAttribute('position').array as Float32Array;
		expect(pos.length / 3).toBe(c.vertices);
		const sha = createHash('sha256')
			.update(Buffer.from(pos.buffer, pos.byteOffset, pos.byteLength))
			.digest('hex');
		expect(sha).toBe(c.sha256);
		expect(printFit(p.siteSize.x, p.siteSize.y)).toEqual(c.fit);
	});

	it('covers every font', () => {
		expect(new Set(baseline.map((c) => c.font))).toEqual(new Set(Object.keys(NAMEPLATE_FONTS)));
	});
});

describe('print rule', () => {
	it('is one inch deep with a 16 in envelope', () => {
		expect(PRINT_RULES.maxLengthMm).toBeCloseTo(406.4);
		expect(MAX_WIDTH_MM).toBe(300);
	});

	it('refuses a forced scale that cannot fit the bed', () => {
		expect(() => printFit(450, 60, { override: 1 })).toThrow(/does not fit/);
	});
});

describe('names', () => {
	it('maps font spellings and rejects unknown fonts', () => {
		expect(resolveFontName('Mochi Pop One')).toBe('Mochiy Pop One');
		expect(resolveFontName(' lobster ')).toBe('Lobster');
		expect(resolveFontName('Comic Sans')).toBeNull();
	});

	it('resolves colour names and hex', () => {
		expect(resolveColor('Light Purple')).toBe('#A18CD4');
		expect(resolveColor('#a18cd4')).toBe('#A18CD4');
		expect(() => resolveColor('Plaid')).toThrow(/unknown colour/);
	});
});

describe('fonts', () => {
	it('reads every font from the package folder', () => {
		for (const file of Object.values(NAMEPLATE_FONTS)) {
			expect(fontPath(file).startsWith(fontDir())).toBe(true);
			expect(readFontFileSync(file).byteLength).toBeGreaterThan(1000);
		}
	});

	it('refuses any other file', () => {
		expect(() => fontPath('../package.json')).toThrow(/not a nameplate font/);
		expect(() => fontPath('licenses/roboto.txt')).toThrow(/not a nameplate font/);
	});
});
