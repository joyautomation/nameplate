import opentype from 'opentype.js';
import { describe, expect, it } from 'vitest';
import {
	BEDS,
	bedAngle,
	buildNameplate,
	nameplateSizeMm,
	NAMEPLATE_FONTS,
	PLATE_LIMITS,
	plateFit,
	sitePlate
} from '../src/lib/index.js';
import { readFontFileSync } from '../src/lib/fonts.js';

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

	it('never prints a longer site plate shorter (no step at 230 mm or 381 mm)', () => {
		let last = 0;
		for (let L = 20; L <= 1200; L += 0.5) {
			const f = plateFit(L, 30);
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
		// 150 x 330 does not fit even at 1x: refused, not shrunk
		expect(plateFit(150, 330)).toEqual({ ok: false, why: 'too_big', mm: [150, 330] });
	});

	it('takes 15 x 2.5 in diagonally on one H2D nozzle; a plate too tall at 381 mm is refused', () => {
		const f = plateFit(15 * IN, 2.5 * IN);
		expect(f.ok).toBe(true);
		if (!f.ok) return;
		expect(f.scale).toBe(1);
		expect(f.angleDeg).toBeGreaterThan(40);
		expect(f.angleDeg).toBeLessThan(50);
		expect(inside(f.mm[0], f.mm[1], f.angleDeg, BEDS.h2dOneNozzle, 3)).toBe(true);
		expect(bedAngle(f.mm[0], f.mm[1], BEDS.a1Mini)).toBeNull();
		// the tallest plate at 381 mm wide that fits
		let hMax = 63.5;
		while (bedAngle(381, hMax + 0.1, BEDS.h2dOneNozzle) !== null) hMax += 0.1;
		expect(hMax).toBeGreaterThan(63.5);
		expect(hMax).toBeLessThan(70);
		expect(plateFit(381, hMax)).toMatchObject({ ok: true, scale: 1 });
		expect(plateFit(381, hMax + 0.2)).toMatchObject({ ok: false, why: 'too_big' });
		// a long name shrunk to 381 mm is refused the same way when it is still too tall there
		const long = plateFit(600, 120); // 381 x 76.2 at 381 mm
		expect(long).toMatchObject({ ok: false, why: 'too_big' });
		if (!long.ok) expect(long.mm[0]).toBeCloseTo(381);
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
				expect(fit.ok, `${t} in ${f}`).toBe(true); // none of these is too tall for the bed
				if (!fit.ok) continue;
				expect(fit.mm[0]).toBeLessThanOrEqual(381 + 1e-6);
				expect(fit.scale).toBeLessThanOrEqual(1.5 + 1e-9);
				expect(inside(fit.mm[0], fit.mm[1], fit.angleDeg, BEDS.h2dOneNozzle, 3)).toBe(true);
			}
		}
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
