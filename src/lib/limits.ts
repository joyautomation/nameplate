// Size limits for a nameplate plate (Things with Words, James 12-19):
//  - always 1 in (25.4 mm) deep: geometry.ts builds every plate at that depth, scaling never touches it
//  - 1.5 to 2.5 in (38.1-63.5 mm) tall: the whole outline, accents and descenders included
//  - at most 15 in (381 mm) long
//  - fits the bed, laid diagonally if it has to. The default bed is the area ONE nozzle of a Bambu H2D reaches
//    (325 x 320 mm, Bambu Studio's extruder_printable_area): a one-colour plate prints with one nozzle. The full
//    350 x 320 bed is reachable only by both nozzles together. 15 x 2.5 in fits that area only diagonally (~44 deg).
//
// Opt-in: printFit and MAX_WIDTH_MM (fit.ts, geometry.ts) keep the older rule for callers that have not moved.

import type { Bed } from './fit.js';

export type PlateLimits = {
	depthMm: number;
	minHeightMm: number;
	maxHeightMm: number;
	maxLengthMm: number;
	/** kept clear at each bed edge */
	bedMarginMm: number;
};

export const PLATE_LIMITS: PlateLimits = {
	depthMm: 25.4,
	minHeightMm: 1.5 * 25.4,
	maxHeightMm: 2.5 * 25.4,
	maxLengthMm: 15 * 25.4,
	bedMarginMm: 3
};

/** Printable areas, in mm. */
export const BEDS = {
	/** Bambu H2D, one nozzle (left 0-325 or right 25-350 in x). */
	h2dOneNozzle: { w: 325, h: 320 } as Bed,
	/** Bambu A1 mini. */
	a1Mini: { w: 180, h: 180 } as Bed
};

const ANGLES = Array.from({ length: 361 }, (_, i) => i * 0.25);

/** Largest scale at which an L x h footprint fits the bed (less margin) at angle `deg` (0 = along the bed's w). */
function scaleAt(L: number, h: number, deg: number, bed: Bed, margin: number) {
	const t = (deg * Math.PI) / 180;
	const c = Math.cos(t),
		s = Math.sin(t);
	return Math.min((bed.w - 2 * margin) / (L * c + h * s), (bed.h - 2 * margin) / (L * s + h * c));
}

/**
 * Smallest angle (0-90 deg, 0.25 deg steps, straight preferred) at which an L x h mm footprint fits the bed with
 * `margin` clear at every edge; null if it fits at no angle.
 */
export function bedAngle(L: number, h: number, bed: Bed, margin = PLATE_LIMITS.bedMarginMm): number | null {
	return ANGLES.find((a) => scaleAt(L, h, a, bed, margin) >= 1 - 1e-9) ?? null;
}

export type PlateFit =
	| {
			ok: true;
			/** length/height scale from site size; depth stays 25.4 mm */
			scale: number;
			/** the printed footprint, mm: [length, height] */
			mm: [number, number];
			/** rotate the plate this much on `bed`; 0 = straight */
			angleDeg: number;
			/** what decided the scale */
			reason: 'site size' | 'short word' | 'min height' | 'max height' | 'max length' | 'bed';
	  }
	| {
			ok: false;
			/** too_long: at the minimum height the plate is longer than maxLengthMm (or than the bed takes) */
			why: 'too_long';
			/** the printed length at the minimum height, mm */
			lengthAtMinHeightMm: number;
	  };

/** Short words are scaled up a little so they feel substantial (as printFit does). */
const SMALL_BELOW_MM = 230;
const SMALL_SCALE = 1.15;

/**
 * Scale and plate angle for a plate whose site-size footprint is L x h mm, within `limits` and on `bed`. The scale
 * is the usual one (1, or 1.15 for a short word) clamped into the range the limits allow; when no scale satisfies
 * them all (a long text in a short font), the plate is refused. `override` forces a scale and throws outside the range.
 */
export function plateFit(
	L: number,
	h: number,
	opts: { limits?: PlateLimits; bed?: Bed; override?: number } = {}
): PlateFit {
	if (!(L > 0 && h > 0)) throw new Error(`bad plate size ${L} x ${h}`);
	const lim = opts.limits ?? PLATE_LIMITS;
	const bed = opts.bed ?? BEDS.h2dOneNozzle;
	const m = lim.bedMarginMm;
	const bedMax = Math.max(...ANGLES.map((a) => scaleAt(L, h, a, bed, m)));

	const lo = lim.minHeightMm / h;
	const caps: [number, 'max height' | 'max length' | 'bed'][] = [
		[lim.maxHeightMm / h, 'max height'],
		[lim.maxLengthMm / L, 'max length'],
		[bedMax, 'bed']
	];
	const [hi, hiReason] = caps.reduce((a, b) => (b[0] < a[0] ? b : a));
	if (lo > hi + 1e-9) return { ok: false, why: 'too_long', lengthAtMinHeightMm: L * lo };

	let scale: number;
	let reason: Extract<PlateFit, { ok: true }>['reason'];
	if (opts.override !== undefined) {
		scale = opts.override;
		reason = 'site size';
		if (!(scale >= lo - 1e-9 && scale <= hi + 1e-9))
			throw new Error(`scale ${scale} is outside ${lo.toFixed(3)}-${hi.toFixed(3)} for a ${L.toFixed(1)} x ${h.toFixed(1)} mm plate`);
	} else {
		const small = L < SMALL_BELOW_MM;
		scale = small ? SMALL_SCALE : 1;
		reason = small ? 'short word' : 'site size';
		if (scale > hi) {
			scale = hi;
			reason = hiReason;
		}
		if (scale < lo) {
			scale = lo;
			reason = 'min height';
		}
	}
	const angleDeg = ANGLES.find((a) => scaleAt(L, h, a, bed, m) >= scale - 1e-9) ?? 0;
	return { ok: true, scale, mm: [L * scale, h * scale], angleDeg, reason };
}
