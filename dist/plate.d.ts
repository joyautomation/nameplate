/**
 * Text, dot bridges and base merged into one mesh at site size (mm), in the same part order and placement
 * as the site's "Export STL". Null when the font has no geometry for the text.
 */
export declare function sitePlate(otFont: any, text: string): {
    mesh: import("three/src/Three.Core.js").BufferGeometry<import("three/src/Three.Core.js").NormalBufferAttributes, import("three/src/Three.Core.js").BufferGeometryEventMap>;
    siteSize: import("three/src/Three.Core.js").Vector3;
    tooWide: boolean;
} | null;
