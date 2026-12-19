import * as THREE from 'three';
export declare const UNIT_MM = 63.5;
export declare const BASE_DEPTH = 0.4;
export declare const TEXT_DEPTH: number;
export declare const MAX_WIDTH_MM = 300;
/** Height of the font's em at site size, mm (2 in). */
export declare const SITE_EM_MM: number;
/** Font name as the site shows it -> file under the package's fonts/ folder. */
export declare const NAMEPLATE_FONTS: Record<string, string>;
/** Resolve an order's font name to a key of NAMEPLATE_FONTS, or null if unknown. */
export declare function resolveFontName(name: string): string | null;
export type Nameplate = {
    text: THREE.BufferGeometry;
    supports: THREE.BufferGeometry[];
    base: THREE.BufferGeometry;
    /** Base width / depth exceeds the MAX_WIDTH_MM printable limit. */
    tooWide: boolean;
};
/** Footprint of a built plate at site size, mm: x = length, y = height (what sitePlate reports as siteSize). */
export declare function nameplateSizeMm(plate: Nameplate): {
    x: number;
    y: number;
};
/**
 * Build a nameplate for `text` in an opentype.js font. Returns null for empty text or a font
 * with no outlines for it. Geometry is in preview units (see UNIT_MM).
 */
export declare function buildNameplate(otFont: any, text: string): Nameplate | null;
