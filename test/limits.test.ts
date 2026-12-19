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
	it('is 1 in deep, 1.5-2.5 in tall, at most 15 in long', () => {
		expect(PLATE_LIMITS.depthMm).toBeCloseTo(25.4);
		expect(PLATE_LIMITS.minHeightMm).toBeCloseTo(38.1);
		expect(PLATE_LIMITS.maxHeightMm).toBeCloseTo(63.5);
		expect(PLATE_LIMITS.maxLengthMm).toBeCloseTo(381);
		expect(BEDS.h2dOneNozzle).toEqual({ w: 325, h: 320 });
	});

	it('every plate is built 1 in deep', () => {
		for (const f of ['Lobster', 'Roboto']) {
			expect(sitePlate(font(f), 'Nyree')!.siteSize.z).toBeCloseTo(PLATE_LIMITS.depthMm, 3);
		}
	});
});

describe('plateFit', () => {
	it('keeps a mid-size plate at site size', () => {
		const f = plateFit(300, 50);
		expect(f).toEqual({ ok: true, scale: 1, mm: [300, 50], angleDeg: 0, reason: 'site size' });
	});

	it('scales a short word up 1.15, capped at 2.5 in tall', () => {
		expect(plateFit(150, 45)).toMatchObject({ ok: true, scale: 1.15, reason: 'short word' });
		const tall = plateFit(160, 70);
		expect(tall).toMatchObject({ ok: true, reason: 'max height' });
		if (tall.ok) expect(tall.mm[1]).toBeCloseTo(63.5);
	});

	it('raises a short plate to 1.5 in tall', () => {
		const f = plateFit(250, 30);
		expect(f).toMatchObject({ ok: true, reason: 'min height' });
		if (f.ok) expect(f.mm[1]).toBeCloseTo(38.1);
	});

	it('shrinks a long plate to 15 in when it stays at least 1.5 in tall', () => {
		const f = plateFit(435.6, 49.6);
		expect(f).toMatchObject({ ok: true, reason: 'max length' });
		if (f.ok) {
			expect(f.mm[0]).toBeCloseTo(381);
			expect(f.mm[1]).toBeGreaterThanOrEqual(38.1);
		}
	});

	it('refuses a plate that would be over 15 in long at 1.5 in tall', () => {
		const f = plateFit(1005.8, 43.8);
		expect(f).toMatchObject({ ok: false, why: 'too_long' });
		if (!f.ok) expect(f.lengthAtMinHeightMm).toBeCloseTo((1005.8 * 38.1) / 43.8);
	});

	it('takes a plate exactly 15 x 2.5 in, diagonally on one H2D nozzle with 3 mm clear', () => {
		const f = plateFit(15 * IN, 2.5 * IN);
		expect(f.ok).toBe(true);
		if (!f.ok) return;
		expect(f.scale).toBeCloseTo(1);
		expect(f.angleDeg).toBeGreaterThan(40);
		expect(f.angleDeg).toBeLessThan(50);
		expect(inside(f.mm[0], f.mm[1], f.angleDeg, BEDS.h2dOneNozzle, 3)).toBe(true);
		// straight it does not fit, and it does not fit the A1 mini at all
		expect(bedAngle(f.mm[0], f.mm[1], BEDS.h2dOneNozzle)).toBe(f.angleDeg);
		expect(bedAngle(f.mm[0], f.mm[1], BEDS.a1Mini)).toBeNull();
	});

	it('refuses a plate just too big for the bed (a smaller bed than the limits assume)', () => {
		// 381 x 63.5 needs ~319 x 314 diagonally; a bed 2 mm short in each axis cannot take it at 2.5 in
		const small = { w: 323, h: 318 };
		expect(bedAngle(381, 63.5, small)).toBeNull();
		const f = plateFit(381, 63.5, { bed: small });
		expect(f).toMatchObject({ ok: true, reason: 'bed' });
		if (f.ok) expect(inside(f.mm[0], f.mm[1], f.angleDeg, small, 3)).toBe(true);
		// and on a bed that cannot take 15 in even at 1.5 in tall, the long plate is refused
		expect(plateFit(381, 38.1, { bed: { w: 250, h: 250 } })).toMatchObject({ ok: false, why: 'too_long' });
	});

	it('refuses a forced scale outside the limits', () => {
		expect(() => plateFit(300, 50, { override: 1.5 })).toThrow(/outside/);
		expect(plateFit(300, 50, { override: 1.2 })).toMatchObject({ ok: true, scale: 1.2 });
	});

	it('keeps every accepted plate inside the limits, on real text', () => {
		const texts = ['ace', 'Al', 'gyp', 'Nyree', 'Mrs. Keilman', 'Alexander Hamilton', 'Ågjy', 'WWWWWWWWWWWWWWWWWWWW'];
		let refused = 0;
		for (const f of Object.keys(NAMEPLATE_FONTS)) {
			const ot = font(f);
			for (const t of texts) {
				const p = sitePlate(ot, t)!;
				const fit = plateFit(p.siteSize.x, p.siteSize.y);
				if (!fit.ok) {
					refused++;
					expect(fit.lengthAtMinHeightMm).toBeGreaterThan(381);
					continue;
				}
				expect(fit.mm[0]).toBeLessThanOrEqual(381 + 1e-6);
				expect(fit.mm[1]).toBeGreaterThanOrEqual(38.1 - 1e-6);
				expect(fit.mm[1]).toBeLessThanOrEqual(63.5 + 1e-6);
				expect(inside(fit.mm[0], fit.mm[1], fit.angleDeg, BEDS.h2dOneNozzle, 3)).toBe(true);
			}
		}
		expect(refused).toBeGreaterThan(0); // the W x 20 lines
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
