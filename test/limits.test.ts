import opentype from 'opentype.js';
import { describe, expect, it } from 'vitest';
import {
	BEDS,
	bedAngle,
	buildNameplate,
	nameplateSizeMm,
	NAMEPLATE_FONTS,
	capHeightRatio,
	letterHeightMm,
	PLATE_LIMITS,
	plateFit,
	SHORT_LETTER_HINT,
	SHORT_LETTER_MM,
	shortLetters,
	SITE_EM_MM,
	sitePlate
} from '../src/lib/index.js';
import { readFontFileSync } from '../src/lib/fonts.js';
import { plateFit as plateFitV030 } from './plate-fit-v0.3.0.js';

const font = (name: string) => opentype.parse(readFontFileSync(NAMEPLATE_FONTS[name]));
const IN = 25.4;

/** Corners of an L x h footprint turned by deg, centred on the bed: every one at least margin inside. */
function inside(L: number, h: number, deg: number, bed: { w: number; h: number }, margin: number) {
	const t = (deg * Math.PI) / 180;
	const c = Math.cos(t),
		s = Math.sin(t);
	const corners = [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1]
	].map(([a, b]) => [(a * L * c) / 2 - (b * h * s) / 2, (a * L * s) / 2 + (b * h * c) / 2]);
	const xs = corners.map((p) => p[0] + bed.w / 2);
	const ys = corners.map((p) => p[1] + bed.h / 2);
	return (
		Math.min(...xs) >= margin - 1e-6 &&
		Math.max(...xs) <= bed.w - margin + 1e-6 &&
		Math.min(...ys) >= margin - 1e-6 &&
		Math.max(...ys) <= bed.h - margin + 1e-6
	);
}

describe('PLATE_LIMITS', () => {
	it('is 1 in deep, at most 15 in wide, short words up to 1.5x, no height limit', () => {
		expect(PLATE_LIMITS).toEqual({ depthMm: 25.4, maxLengthMm: 381, bedMarginMm: 3, shortBelowMm: 230, maxShortScale: 1.5 });
		expect(BEDS.h2dOneNozzle).toEqual({ w: 325, h: 320 });
	});

	it('every plate is built 1 in deep', () => {
		for (const f of ['Lobster', 'Roboto']) {
			expect(sitePlate(font(f), 'Nyree')!.siteSize.z).toBeCloseTo(PLATE_LIMITS.depthMm, 3);
		}
	});
});

describe('plateFit', () => {
	it('keeps a mid-size plate at site size, whatever its height', () => {
		expect(plateFit(300, 50)).toEqual({ ok: true, scale: 1, mm: [300, 50], angleDeg: 0, reason: 'site size' });
		// 1 in tall and 3.5 in tall: no height rule any more
		expect(plateFit(300, 25.4)).toMatchObject({ ok: true, scale: 1 });
		const tall = plateFit(250, 89);
		expect(tall).toMatchObject({ ok: true, scale: 1, reason: 'site size' });
	});

	it('takes a plate exactly 381 mm wide as it is, and shrinks one just over to 381 mm', () => {
		const at = plateFit(381, 50);
		expect(at).toMatchObject({ ok: true, scale: 1, reason: 'site size' });
		if (at.ok) expect(at.mm[0]).toBe(381);
		const over = plateFit(381.5, 50);
		expect(over).toMatchObject({ ok: true, reason: 'max length' });
		if (over.ok) {
			expect(over.mm[0]).toBeCloseTo(381, 9);
			expect(over.scale).toBeLessThan(1);
		}
		// a long, short-lettered text shrinks with no floor
		const long = plateFit(1005.8, 43.8);
		expect(long).toMatchObject({ ok: true, reason: 'max length' });
		if (long.ok) {
			expect(long.mm[0]).toBeCloseTo(381);
			expect(long.mm[1]).toBeCloseTo((43.8 * 381) / 1005.8);
		}
	});

	it('scales a short word toward 230 mm long, at most 1.5x', () => {
		expect(plateFit(100, 40)).toMatchObject({ ok: true, scale: 1.5, mm: [150, 60], reason: 'short word' });
		expect(plateFit(153, 40)).toMatchObject({ ok: true, scale: 1.5, reason: 'short word' });
		const f = plateFit(200, 40);
		expect(f).toMatchObject({ ok: true, reason: 'short word' });
		if (f.ok) {
			expect(f.scale).toBeCloseTo(1.15);
			expect(f.mm[0]).toBeCloseTo(230);
		}
		expect(plateFit(230, 40)).toMatchObject({ ok: true, scale: 1, reason: 'site size' });
	});

	it.each([30, 80, 130])('never prints a longer site plate shorter (no step at 230 mm or 381 mm; h %s mm)', (h) => {
		let last = 0;
		for (let L = 20; L <= 1200; L += 0.5) {
			const f = plateFit(L, h);
			expect(f.ok).toBe(true);
			if (!f.ok) continue;
			expect(f.mm[0]).toBeGreaterThanOrEqual(last - 1e-9);
			expect(f.mm[0]).toBeLessThanOrEqual(381 + 1e-9);
			last = f.mm[0];
		}
	});

	it('a tall short word at 1.5x prints when it fits the bed, and gives up only boost when it does not', () => {
		// 150 x 100 at 1.5x = 225 x 150: fits one H2D nozzle straight
		const fits = plateFit(150, 100);
		expect(fits).toMatchObject({ ok: true, scale: 1.5, mm: [225, 150], angleDeg: 0, reason: 'short word' });
		// 150 x 250 at 1.5x = 225 x 375 fits no angle; the boost stops where the bed does (above 1x)
		const cut = plateFit(150, 250);
		expect(cut).toMatchObject({ ok: true, reason: 'bed' });
		if (cut.ok) {
			expect(cut.scale).toBeGreaterThan(1);
			expect(cut.scale).toBeLessThan(1.5);
			expect(inside(cut.mm[0], cut.mm[1], cut.angleDeg, BEDS.h2dOneNozzle, 3)).toBe(true);
			expect(bedAngle(cut.mm[0] * 1.01, cut.mm[1] * 1.01, BEDS.h2dOneNozzle)).toBeNull();
		}
		// 150 x 330 does not fit even at 1x: shrunk until it fits (#444), not refused
		const tall = plateFit(150, 330);
		expect(tall).toMatchObject({ ok: true, reason: 'too tall' });
		expect(tall.scale).toBeLessThan(1);
		expect(inside(tall.mm[0], tall.mm[1], tall.angleDeg, BEDS.h2dOneNozzle, 3)).toBe(true);
		expect(bedAngle(tall.mm[0] * 1.01, tall.mm[1] * 1.01, BEDS.h2dOneNozzle)).toBeNull();
	});

	it('takes 15 x 2.5 in diagonally on one H2D nozzle; a plate too tall at 381 mm is shrunk until it fits', () => {
		const f = plateFit(15 * IN, 2.5 * IN);
		expect(f.scale).toBe(1);
		expect(f.angleDeg).toBeGreaterThan(40);
		expect(f.angleDeg).toBeLessThan(50);
		expect(inside(f.mm[0], f.mm[1], f.angleDeg, BEDS.h2dOneNozzle, 3)).toBe(true);
		expect(bedAngle(f.mm[0], f.mm[1], BEDS.a1Mini)).toBeNull();
		// the tallest plate at 381 mm wide that fits as it is
		let hMax = 63.5;
		while (bedAngle(381, hMax + 0.1, BEDS.h2dOneNozzle) !== null) hMax += 0.1;
		expect(hMax).toBeGreaterThan(63.5);
		expect(hMax).toBeLessThan(70);
		expect(plateFit(381, hMax)).toMatchObject({ ok: true, scale: 1, reason: 'site size' });
		const over = plateFit(381, hMax + 0.2);
		expect(over).toMatchObject({ ok: true, reason: 'too tall' });
		expect(over.scale).toBeLessThan(1);
		expect(over.scale).toBeGreaterThan(0.99);
		expect(inside(over.mm[0], over.mm[1], over.angleDeg, BEDS.h2dOneNozzle, 3)).toBe(true);
		// a long name shrunk to 381 mm and still too tall there shrinks further, below 381 mm
		const long = plateFit(600, 120); // 381 x 76.2 at 381 mm
		expect(long).toMatchObject({ ok: true, reason: 'too tall' });
		expect(long.mm[0]).toBeLessThan(381);
		expect(inside(long.mm[0], long.mm[1], long.angleDeg, BEDS.h2dOneNozzle, 3)).toBe(true);
	});

	it('never refuses, never prints over 381 mm or 1.5x, always fits the bed (L 5-1200 mm, h 5-340 mm)', () => {
		for (let L = 5; L <= 1200; L += 7.3) {
			for (let h = 5; h <= 340; h += 4.1) {
				const f = plateFit(L, h);
				expect(f.ok).toBe(true);
				expect(f.mm[0]).toBeLessThanOrEqual(381 + 1e-6);
				expect(f.scale).toBeLessThanOrEqual(1.5 + 1e-9);
				expect(f.scale).toBeGreaterThan(0);
				expect(inside(f.mm[0], f.mm[1], f.angleDeg, BEDS.h2dOneNozzle, 3 - 1e-6), `${L} x ${h}`).toBe(true);
			}
		}
	});

	it('keeps every plate v0.3.0 accepted at the same scale, angle and reason (stored orders and the worker rely on it)', () => {
		let accepted = 0;
		let refused = 0;
		for (let L = 5; L <= 1200; L += 3.7) {
			for (let h = 5; h <= 340; h += 2.9) {
				const was = plateFitV030(L, h);
				const now = plateFit(L, h);
				if (!was.ok) {
					refused++;
					expect(now.reason).toBe('too tall');
					continue;
				}
				accepted++;
				expect(now).toEqual(was);
			}
		}
		expect(accepted).toBeGreaterThan(1000);
		expect(refused).toBeGreaterThan(1000);
	});

	it('refuses a forced scale above the width or the bed', () => {
		expect(() => plateFit(300, 50, { override: 1.5 })).toThrow(/outside/);
		expect(() => plateFit(150, 250, { override: 1.5 })).toThrow(/outside/);
		expect(plateFit(300, 50, { override: 1.2 })).toMatchObject({ ok: true, scale: 1.2 });
		expect(plateFit(300, 50, { override: 0.5 })).toMatchObject({ ok: true, scale: 0.5 });
	});

	it('keeps every accepted plate at most 381 mm wide and on one H2D nozzle, on real text', () => {
		const texts = ['ace', 'Al', 'gyp', 'Nyree', 'Mrs. Keilman', 'Alexander Hamilton', 'Ågjy', 'WWWWWWWWWWWWWWWWWWWW'];
		for (const f of Object.keys(NAMEPLATE_FONTS)) {
			const ot = font(f);
			for (const t of texts) {
				const p = sitePlate(ot, t)!;
				const fit = plateFit(p.siteSize.x, p.siteSize.y);
				expect(fit.reason, `${t} in ${f}`).not.toBe('too tall'); // none of these is too tall for the bed
				expect(fit.mm[0]).toBeLessThanOrEqual(381 + 1e-6);
				expect(fit.scale).toBeLessThanOrEqual(1.5 + 1e-9);
				expect(inside(fit.mm[0], fit.mm[1], fit.angleDeg, BEDS.h2dOneNozzle, 3)).toBe(true);
			}
		}
	});
});

describe('short letters (James #444: warn, never refuse)', () => {
	const fitOf = (f: string, t: string) => {
		const ot = font(f);
		const p = sitePlate(ot, t)!;
		const fit = plateFit(p.siteSize.x, p.siteSize.y);
		const letterMm = letterHeightMm(ot, fit.scale);
		return { fit, letterMm, warn: shortLetters(fit, letterMm) };
	};

	it('measures the capitals: the em is 2 in at site size; Lobster capitals are 0.75 em', () => {
		expect(SITE_EM_MM).toBeCloseTo(50.8, 9);
		expect(capHeightRatio(font('Lobster'))).toBeCloseTo(0.75, 3);
		expect(letterHeightMm(font('Lobster'), 1)).toBeCloseTo(38.1, 1);
		expect(letterHeightMm(font('Lobster'), 0.5)).toBeCloseTo(19.05, 1);
		// a font object without an H falls back to OS/2, then 0.7
		expect(capHeightRatio({ unitsPerEm: 1000, charToGlyph: () => ({ index: 0 }), tables: { os2: { sCapHeight: 650 } } })).toBe(0.65);
		expect(capHeightRatio({ unitsPerEm: 1000, charToGlyph: () => ({ index: 0 }), tables: {} })).toBe(0.7);
		expect(SHORT_LETTER_MM).toBe(25.4);
		expect(SHORT_LETTER_HINT).toMatch(/Single words tend to produce better results/);
	});

	it('warns for a phrase shrunk to fit the bed and for long text with small capitals, not for a name', () => {
		const hb = fitOf('Pacifico', 'Happy Birthday!!'); // refused by v0.3.0
		expect(hb.fit.reason).toBe('too tall');
		expect(hb.warn).toBe(true);
		expect(fitOf('Pacifico', 'WWWWWWWWWWWWWWWWWWWW').warn).toBe(true); // capitals about 13 mm
		for (const [f, t] of [['Lobster', 'Cody'], ['Pacifico', 'Ågjy'], ['Roboto', 'Mrs. Keilman'], ['Bangers', 'Nyree']]) {
			const r = fitOf(f, t);
			expect(r.warn, `${t} in ${f}: ${r.letterMm.toFixed(1)} mm`).toBe(false);
			expect(r.letterMm).toBeGreaterThanOrEqual(SHORT_LETTER_MM);
		}
		expect(shortLetters({ reason: 'max length' }, 25.3)).toBe(true);
		expect(shortLetters({ reason: 'max length' }, 25.4)).toBe(false);
		expect(shortLetters({ reason: 'too tall' }, 40)).toBe(true);
	});
});

describe('nameplateSizeMm', () => {
	it('matches sitePlate', () => {
		for (const [f, t] of [
			['Lobster', 'Nyree'],
			['Pacifico', 'Ågjy'],
			['Roboto', "Mrs. O'Neil"]
		]) {
			const ot = font(f);
			const a = nameplateSizeMm(buildNameplate(ot, t)!);
			const b = sitePlate(ot, t)!.siteSize;
			expect(a.x).toBeCloseTo(b.x, 3);
			expect(a.y).toBeCloseTo(b.y, 3);
		}
	});
});
