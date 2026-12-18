// Print-size rule for nameplates:
//  - always 1 inch deep (25.4 mm); only length and letter height scale
//  - never longer than 16 in (the biggest envelope)
//  - must fit on the bed, diagonally if needed
//  - short words get scaled up a little so they feel substantial
//    (plates of about 170-210 mm were printed at 1.15; smallBelowMm is a guess from those)

export type Bed = { w: number; h: number };

export const PRINT_RULES = {
	/** Bambu H2D/H2C area both nozzles can reach. Pass `bed` to printFit to override. */
	bed: { w: 300, h: 320 } as Bed,
	/** kept clear at each bed edge */
	bedMarginMm: 3,
	maxLengthMm: 16 * 25.4,
	smallBelowMm: 230,
	smallScale: 1.15
};

/** Largest scale at which an L x h footprint fits the bed at angle `deg` (0 = along the bed's w). */
function scaleAt(L: number, h: number, deg: number, bed: Bed, margin: number) {
	const t = (deg * Math.PI) / 180;
	const c = Math.cos(t),
		s = Math.sin(t);
	return Math.min((bed.w - 2 * margin) / (L * c + h * s), (bed.h - 2 * margin) / (L * s + h * c));
}

export type PrintFit = {
	scale: number;
	/** rotate the plate this much on the build plate; 0 = straight */
	angleDeg: number;
	reason: 'site size' | 'short word' | 'envelope' | 'bed';
};

/**
 * Scale (length/height only) and plate angle for a nameplate whose site-size footprint is
 * L x h mm. `override` forces a scale (still reports the angle needed, or Infinity-free error).
 */
export function printFit(
	L: number,
	h: number,
	opts: { bed?: Bed; override?: number } = {}
): PrintFit {
	const bed = opts.bed ?? PRINT_RULES.bed;
	const m = PRINT_RULES.bedMarginMm;
	const angles = Array.from({ length: 361 }, (_, i) => i * 0.25);
	const bedMax = Math.max(...angles.map((a) => scaleAt(L, h, a, bed, m)));

	let scale: number;
	let reason: PrintFit['reason'];
	if (opts.override !== undefined) {
		scale = opts.override;
		reason = 'site size';
		if (scale > bedMax + 1e-9)
			throw new Error(
				`scale ${scale} does not fit a ${bed.w}x${bed.h} bed even diagonally (max ${bedMax.toFixed(3)})`
			);
	} else {
		scale = 1;
		reason = 'site size';
		if (L < PRINT_RULES.smallBelowMm) {
			scale = PRINT_RULES.smallScale;
			reason = 'short word';
		}
		if (L * scale > PRINT_RULES.maxLengthMm) {
			scale = PRINT_RULES.maxLengthMm / L;
			reason = 'envelope';
		}
		if (scale > bedMax) {
			scale = bedMax;
			reason = 'bed';
		}
	}
	// smallest angle that fits at this scale (prefer straight)
	const angleDeg = angles.find((a) => scaleAt(L, h, a, bed, m) >= scale - 1e-9) ?? 45;
	return { scale, angleDeg, reason };
}
