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
    /** Always true since v0.4.0 (a plate too tall for the bed is shrunk, not refused); kept for callers' checks. */
    ok: true;
    /** length/height scale from site size; depth stays 25.4 mm */
    scale: number;
    /** the printed footprint, mm: [length, height] */
    mm: [number, number];
    /** rotate the plate this much on `bed`; 0 = straight */
    angleDeg: number;
    /**
     * what decided the scale: 'bed' = a short word's boost cut back so it fits the bed (still 1x or more);
     * 'too tall' = a plate too tall for the bed at its width (site size, or 381 mm), shrunk until it fits.
     */
    reason: 'site size' | 'short word' | 'max length' | 'bed' | 'too tall';
};
/**
 * Scale and plate angle for a plate whose site-size footprint is L x h mm, within `limits` and on `bed`.
 * The scale is 1, or maxLengthMm / L for a plate longer than that. A short word is scaled up toward shortBelowMm
 * long, at most maxShortScale, and only as far as the bed takes it. A plate that does not fit the bed at its width
 * is shrunk to the largest scale that fits ('too tall'). Never refused.
 * `override` forces a scale and throws above the width or the bed.
 */
export declare function plateFit(L: number, h: number, opts?: {
    limits?: PlateLimits;
    bed?: Bed;
    override?: number;
}): PlateFit;
/** Capitals shorter than this when printed (mm) make the designer warn (James #444: warn, never refuse). */
export declare const SHORT_LETTER_MM = 25.4;
/** The font's capital height as a share of its em: the H's top, else OS/2 sCapHeight, else 0.7. */
export declare function capHeightRatio(otFont: any): number;
/** How tall the font's capitals print on a plate at `scale` (from site size), mm. */
export declare function letterHeightMm(otFont: any, scale: number): number;
/**
 * Whether the designer should warn that the letters print short: capitals under SHORT_LETTER_MM, or a plate shrunk to
 * fit the bed ('too tall'). A warning, never a refusal.
 */
export declare function shortLetters(fit: Pick<PlateFit, 'reason'>, letterMm: number): boolean;
/** What the preview's onFit reports: the fit, the printed capital height (mm) and whether to warn. */
export type PreviewFit = PlateFit & {
    letterMm: number;
    shortLetters: boolean;
};
/** The copy both designers show with shortLetters (James #444). */
export declare const SHORT_LETTER_HINT = "The letters will print small. Single words tend to produce better results.";
