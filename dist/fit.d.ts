export type Bed = {
    w: number;
    h: number;
};
export declare const PRINT_RULES: {
    /** Bambu H2D/H2C area both nozzles can reach. Pass `bed` to printFit to override. */
    bed: Bed;
    /** kept clear at each bed edge */
    bedMarginMm: number;
    maxLengthMm: number;
    smallBelowMm: number;
    smallScale: number;
};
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
export declare function printFit(L: number, h: number, opts?: {
    bed?: Bed;
    override?: number;
}): PrintFit;
