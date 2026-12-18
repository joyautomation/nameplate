// Site-size nameplate mesh in mm, for headless print builds and server-side printability checks.
// No file system here: the caller parses the font (opentype.js) however it can reach it.
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildNameplate, UNIT_MM } from './geometry.js';
/**
 * Text, dot bridges and base merged into one mesh at site size (mm), in the same part order and placement
 * as the site's "Export STL". Null when the font has no geometry for the text.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function sitePlate(otFont, text) {
    const plate = buildNameplate(otFont, text);
    if (!plate)
        return null;
    const parts = [plate.text, ...plate.supports, plate.base].map((g) => {
        const ng = g.index ? g.toNonIndexed() : g.clone();
        ng.deleteAttribute('uv');
        return ng;
    });
    const mesh = mergeGeometries(parts);
    mesh.scale(UNIT_MM, UNIT_MM, UNIT_MM);
    mesh.computeBoundingBox();
    const siteSize = mesh.boundingBox.max.clone().sub(mesh.boundingBox.min);
    return { mesh, siteSize, tooWide: plate.tooWide };
}
