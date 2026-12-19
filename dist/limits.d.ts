import type { Bed } from './fit.js';
export type PlateLimits = {
    depthMm: number;
    minHeightMm: number;
    maxHeightMm: number;
    maxLengthMm: number;
    /** kept clear at each bed edge */
    bedMarginMm: number;
};
export declare const PLATE_LIMITS: PlateLimits;
/** Printable areas, in mm. */
export declare const BEDS: {
    /** Bambu H2D, one nozzle (left 0-325 or right 25-350 in x). */
    h2dOneNozzle: Bed;
    /** Bambu A1 mini. */
    a1Mini: Bed;
};
/**
 * Smallest angle (0-90 deg, 0.25 deg steps, straight preferred) at which an L x h mm footprint fits the bed with
 * `margin` clear at every edge; null if it fits at no angle.
 */
export declare function bedAngle(L: number, h: number, bed: Bed, margin?: number): number | null;
export type PlateFit = {
    ok: true;
    /** length/height scale from site size; depth stays 25.4 mm */
    scale: number;
    /** the printed footprint, mm: [length, height] */
    mm: [number, number];
    /** rotate the plate this much on `bed`; 0 = straight */
    angleDeg: number;
    /** what decided the scale */
    reason: 'site size' | 'short word' | 'min height' | 'max height' | 'max length' | 'bed';
} | {
    ok: false;
    /** too_long: at the minimum height the plate is longer than maxLengthMm (or than the bed takes) */
    why: 'too_long';
    /** the printed length at the minimum height, mm */
    lengthAtMinHeightMm: number;
};
/**
 * Scale and plate angle for a plate whose site-size footprint is L x h mm, within `limits` and on `bed`. The scale
 * is the usual one (1, or 1.15 for a short word) clamped into the range the limits allow; when no scale satisfies
 * them all (a long text in a short font), the plate is refused. `override` forces a scale and throws outside the range.
 */
export declare function plateFit(L: number, h: number, opts?: {
    limits?: PlateLimits;
    bed?: Bed;
    override?: number;
}): PlateFit;
