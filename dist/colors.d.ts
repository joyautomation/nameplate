/** Colour name -> Bambu PLA Basic sRGB hex. Red/Yellow/Blue are matched to printed plates; the rest are
 *  Bambu's published PLA Basic colours (Light Purple and Gray are approximate). */
export declare const PLA_BASIC: Record<string, string>;
/** "Light Purple" or "#a18cd4" -> "#A18CD4". Throws on an unknown name so a typo never renders silently. */
export declare function resolveColor(c: string): string;
