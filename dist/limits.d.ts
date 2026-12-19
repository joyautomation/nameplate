import type { Bed } from './fit.js';
export type PlateLimits = {
    depthMm: number;
    maxLengthMm: number;
    /** kept clear at each bed edge */
    bedMarginMm: number;
    /** a plate shorter than this at site size is a short word: scaled up toward this length */
    shortBelowMm: number;
    /** the most a short word is scaled up */
    maxShortScale: number;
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
    /** what decided the scale: 'bed' = a short word's boost cut back so it fits the bed */
    reason: 'site size' | 'short word' | 'max length' | 'bed';
} | {
    ok: false;
    /** too_big: at its width (site size, or shrunk to maxLengthMm) the plate fits the bed at no angle */
    why: 'too_big';
    /** the footprint that does not fit, mm: [length, height] */
    mm: [number, number];
};
/**
 * Scale and plate angle for a plate whose site-size footprint is L x h mm, within `limits` and on `bed`.
 * The scale is 1, or maxLengthMm / L for a plate longer than that. A short word is scaled up toward shortBelowMm
 * long, at most maxShortScale, and only as far as the bed takes it. The bed never shrinks a plate below that: if it
 * does not fit there, the plate is refused. Printed length never falls as the site length grows.
 * `override` forces a scale and throws above the width or the bed.
 */
export declare function plateFit(L: number, h: number, opts?: {
    limits?: PlateLimits;
    bed?: Bed;
    override?: number;
}): PlateFit;
