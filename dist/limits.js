// Size rule for a nameplate plate (Things with Words, James 12-19, v2; #444 answers in v0.4.0):
//  - always 1 in (25.4 mm) deep: geometry.ts builds every plate at that depth, scaling never touches it
//  - at most 15 in (381 mm) wide (the plate's length): a longer plate is shrunk to 381 mm
//  - no height limit and no minimum letter height: a plate only has to fit the printer. The default bed is the area
//    ONE nozzle of a Bambu H2D reaches (325 x 320 mm, Bambu Studio's extruder_printable_area), laid diagonally if it
//    has to. A plate too tall to fit there at its width is shrunk until it fits (reason 'too tall'), never refused.
//  - short words (under 230 mm long at site size) are scaled up toward 230 mm, at most 1.5x: the boost gives way
//    to the bed, never below 1x.
//  - the designer warns when the letters print short (shortLetters: capitals under SHORT_LETTER_MM, or shrunk to
//    fit the bed): "single words tend to produce better results".
//
// Opt-in: printFit and MAX_WIDTH_MM (fit.ts, geometry.ts) keep the older rule for callers that have not moved.
import { SITE_EM_MM } from './geometry.js';
export const PLATE_LIMITS = {
    depthMm: 25.4,
    maxLengthMm: 15 * 25.4,
    bedMarginMm: 3,
    shortBelowMm: 230,
    maxShortScale: 1.5
};
/** Printable areas, in mm. */
export const BEDS = {
    /** Bambu H2D, one nozzle (left 0-325 or right 25-350 in x). */
    h2dOneNozzle: { w: 325, h: 320 },
    /** Bambu A1 mini. */
    a1Mini: { w: 180, h: 180 }
};
const ANGLES = Array.from({ length: 361 }, (_, i) => i * 0.25);
/** Largest scale at which an L x h footprint fits the bed (less margin) at angle `deg` (0 = along the bed's w). */
function scaleAt(L, h, deg, bed, margin) {
    const t = (deg * Math.PI) / 180;
    const c = Math.cos(t), s = Math.sin(t);
    return Math.min((bed.w - 2 * margin) / (L * c + h * s), (bed.h - 2 * margin) / (L * s + h * c));
}
/**
 * Smallest angle (0-90 deg, 0.25 deg steps, straight preferred) at which an L x h mm footprint fits the bed with
 * `margin` clear at every edge; null if it fits at no angle.
 */
export function bedAngle(L, h, bed, margin = PLATE_LIMITS.bedMarginMm) {
    return ANGLES.find((a) => scaleAt(L, h, a, bed, margin) >= 1 - 1e-9) ?? null;
}
/**
 * Scale and plate angle for a plate whose site-size footprint is L x h mm, within `limits` and on `bed`.
 * The scale is 1, or maxLengthMm / L for a plate longer than that. A short word is scaled up toward shortBelowMm
 * long, at most maxShortScale, and only as far as the bed takes it. A plate that does not fit the bed at its width
 * is shrunk to the largest scale that fits ('too tall'). Never refused.
 * `override` forces a scale and throws above the width or the bed.
 */
export function plateFit(L, h, opts = {}) {
    if (!(L > 0 && h > 0))
        throw new Error(`bad plate size ${L} x ${h}`);
    const lim = opts.limits ?? PLATE_LIMITS;
    const bed = opts.bed ?? BEDS.h2dOneNozzle;
    const m = lim.bedMarginMm;
    const bedMax = Math.max(...ANGLES.map((a) => scaleAt(L, h, a, bed, m)));
    const widthMax = lim.maxLengthMm / L;
    let scale;
    let reason;
    if (opts.override !== undefined) {
        scale = opts.override;
        reason = 'site size';
        const hi = Math.min(widthMax, bedMax);
        if (!(scale > 0 && scale <= hi + 1e-9))
            throw new Error(`scale ${scale} is outside 0-${hi.toFixed(3)} for a ${L.toFixed(1)} x ${h.toFixed(1)} mm plate`);
    }
    else {
        const base = Math.min(1, widthMax);
        if (bedMax < base - 1e-9) {
            scale = bedMax;
            reason = 'too tall';
        }
        else {
            scale = base;
            reason = base < 1 ? 'max length' : 'site size';
        }
        if (reason !== 'too tall' && L < lim.shortBelowMm) {
            const boost = Math.min(lim.maxShortScale, lim.shortBelowMm / L, widthMax);
            if (boost > scale) {
                scale = Math.min(boost, bedMax);
                reason = scale < boost - 1e-9 ? 'bed' : 'short word';
            }
        }
    }
    const angleDeg = ANGLES.find((a) => scaleAt(L, h, a, bed, m) >= scale - 1e-9) ?? 0;
    return { ok: true, scale, mm: [L * scale, h * scale], angleDeg, reason };
}
/** Capitals shorter than this when printed (mm) make the designer warn (James #444: warn, never refuse). */
export const SHORT_LETTER_MM = 25.4;
/** The font's capital height as a share of its em: the H's top, else OS/2 sCapHeight, else 0.7. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function capHeightRatio(otFont) {
    const upm = otFont?.unitsPerEm || 1000;
    const h = otFont?.charToGlyph?.('H');
    const top = h && h.index ? h.getBoundingBox().y2 : 0;
    if (top > 0)
        return top / upm;
    const os2 = otFont?.tables?.os2?.sCapHeight;
    return os2 > 0 ? os2 / upm : 0.7;
}
/** How tall the font's capitals print on a plate at `scale` (from site size), mm. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function letterHeightMm(otFont, scale) {
    return capHeightRatio(otFont) * SITE_EM_MM * scale;
}
/**
 * Whether the designer should warn that the letters print short: capitals under SHORT_LETTER_MM, or a plate shrunk to
 * fit the bed ('too tall'). A warning, never a refusal.
 */
export function shortLetters(fit, letterMm) {
    return fit.reason === 'too tall' || letterMm < SHORT_LETTER_MM;
}
/** The copy both designers show with shortLetters (James #444). */
export const SHORT_LETTER_HINT = 'The letters will print small. Single words tend to produce better results.';
