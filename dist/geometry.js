// Nameplate geometry, shared by the browser preview (svelte/NameplatePreview.svelte) and headless
// print builds, so what a customer previews is what gets printed.
// Pure three.js + opentype.js: no renderer, DOM or WebGL needed.
//
// Units: "preview units", where the base is BASE_DEPTH (0.4) deep and that is 1 inch, so
// 1 unit = UNIT_MM (63.5) mm. Text and base share the z = 0 plane (the flat side for the bed);
// the base extrudes to z = 0.4, the text to z = 0.2, the dot bridges to z = 0.1.
import * as THREE from 'three';
export const UNIT_MM = 63.5;
export const BASE_DEPTH = 0.4;
export const TEXT_DEPTH = BASE_DEPTH / 2;
export const MAX_WIDTH_MM = 300;
/** Text size and scene scale buildNameplate draws with: the font's em is SITE_EM_MM tall at site size. */
const FONT_SIZE = 80;
const SCENE_SCALE = 0.01;
/** Height of the font's em at site size, mm (2 in). */
export const SITE_EM_MM = FONT_SIZE * SCENE_SCALE * UNIT_MM;
const MAX_WIDTH_RATIO = MAX_WIDTH_MM / (BASE_DEPTH * UNIT_MM);
/** Font name as the site shows it -> file under the package's fonts/ folder. */
export const NAMEPLATE_FONTS = {
    Lobster: 'lobster.woff',
    'Permanent Marker': 'permanent-marker.woff',
    Pacifico: 'pacifico.woff',
    'Mochiy Pop One': 'mochiy-pop-one.woff',
    Creepster: 'creepster.woff',
    'Dancing Script': 'dancing-script.woff',
    Roboto: 'roboto.woff',
    Bangers: 'bangers.woff'
};
/** Other spellings seen in orders (Etsy's "Style" option) -> site font name. */
const FONT_ALIASES = {
    'mochi pop one': 'Mochiy Pop One'
};
/** Resolve an order's font name to a key of NAMEPLATE_FONTS, or null if unknown. */
export function resolveFontName(name) {
    const n = name.trim().toLowerCase();
    const direct = Object.keys(NAMEPLATE_FONTS).find((k) => k.toLowerCase() === n);
    return direct ?? FONT_ALIASES[n] ?? null;
}
/** Footprint of a built plate at site size, mm: x = length, y = height (what sitePlate reports as siteSize). */
export function nameplateSizeMm(plate) {
    const box = new THREE.Box3();
    for (const g of [plate.text, ...plate.supports, plate.base]) {
        g.computeBoundingBox();
        box.union(g.boundingBox);
    }
    return { x: (box.max.x - box.min.x) * UNIT_MM, y: (box.max.y - box.min.y) * UNIT_MM };
}
function getShapeBounds(shape) {
    const points = shape.getPoints();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of points) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
    }
    return {
        minX,
        maxX,
        minY,
        maxY,
        centerX: (minX + maxX) / 2,
        centerY: (minY + maxY) / 2
    };
}
/** Resample a closed outline so straight edges get points too (spacing ~0.5 font units). */
function densify(pts, step = 0.5) {
    const out = [];
    for (let k = 0; k < pts.length; k++) {
        const a = pts[k];
        const b = pts[(k + 1) % pts.length];
        const n = Math.max(1, Math.ceil(a.distanceTo(b) / step));
        for (let t = 0; t < n; t++)
            out.push(a.clone().lerp(b, t / n));
    }
    return out;
}
/** Convex hull (Andrew's monotone chain). */
function convexHull(pts) {
    const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
    if (p.length < 3)
        return p;
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [];
    for (const q of p) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0)
            lower.pop();
        lower.push(q);
    }
    const upper = [];
    for (const q of [...p].reverse()) {
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0)
            upper.pop();
        upper.push(q);
    }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
}
/** Floating punctuation that needs a sturdy bridge. */
const QUOTE_CHARS = "'\u2019\u2018`\"\u201C\u201D";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function createTextGeometry(otFont, textString, fontSize) {
    if (!textString)
        return null;
    // One path per glyph (same outlines, kerning and ligatures as getPath), so each contour
    // knows which glyph it came from: a dot is bridged to its own letter (the i's stem), not to
    // a neighbour that leans under it (a double l in Pacifico).
    const glyphPaths = otFont.getPaths(textString, 0, 0, fontSize);
    const subpaths = [];
    const subpathGlyph = [];
    let currentPath = null;
    glyphPaths.forEach((glyphPath, glyphIndex) => {
        currentPath = null;
        for (const cmd of glyphPath.commands) {
            if (cmd.type === 'M') {
                currentPath = new THREE.Path();
                currentPath.moveTo(cmd.x, -cmd.y);
                subpaths.push(currentPath);
                subpathGlyph.push(glyphIndex);
            }
            else if (cmd.type === 'L' && currentPath) {
                currentPath.lineTo(cmd.x, -cmd.y);
            }
            else if (cmd.type === 'C' && currentPath) {
                currentPath.bezierCurveTo(cmd.x1, -cmd.y1, cmd.x2, -cmd.y2, cmd.x, -cmd.y);
            }
            else if (cmd.type === 'Q' && currentPath) {
                currentPath.quadraticCurveTo(cmd.x1, -cmd.y1, cmd.x, -cmd.y);
            }
            else if (cmd.type === 'Z' && currentPath) {
                currentPath.closePath();
            }
        }
    });
    if (subpaths.length === 0)
        return null;
    const pathsWithArea = subpaths.map((p, k) => {
        const points = p.getPoints();
        const area = THREE.ShapeUtils.area(points);
        return { path: p, area: Math.abs(area), isClockwise: area < 0, glyph: subpathGlyph[k] };
    });
    pathsWithArea.sort((a, b) => b.area - a.area);
    const shapes = [];
    const shapeGlyph = [];
    const usedAsHole = new Set();
    function isPointInShape(point, shapePoints) {
        let inside = false;
        for (let i = 0, j = shapePoints.length - 1; i < shapePoints.length; j = i++) {
            const xi = shapePoints[i].x, yi = shapePoints[i].y;
            const xj = shapePoints[j].x, yj = shapePoints[j].y;
            if (yi > point.y !== yj > point.y &&
                point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi) {
                inside = !inside;
            }
        }
        return inside;
    }
    for (let i = 0; i < pathsWithArea.length; i++) {
        if (usedAsHole.has(i))
            continue;
        const outer = pathsWithArea[i];
        if (!outer.isClockwise)
            continue;
        const shape = new THREE.Shape(outer.path.getPoints());
        const outerPoints = outer.path.getPoints();
        for (let j = i + 1; j < pathsWithArea.length; j++) {
            if (usedAsHole.has(j))
                continue;
            const inner = pathsWithArea[j];
            if (inner.isClockwise)
                continue;
            const innerPoints = inner.path.getPoints();
            if (innerPoints.length > 0 && isPointInShape(innerPoints[0], outerPoints)) {
                shape.holes.push(inner.path);
                usedAsHole.add(j);
            }
        }
        shapes.push(shape);
        shapeGlyph.push(outer.glyph);
    }
    if (shapes.length === 0)
        return null;
    // Get character positions for dot-to-stem search
    const charBounds = [];
    let xPos = 0;
    for (let ci = 0; ci < textString.length; ci++) {
        const char = textString[ci];
        const glyph = otFont.charToGlyph(char);
        const advance = (glyph.advanceWidth || 0) * (fontSize / otFont.unitsPerEm);
        if (ci > 0) {
            const prevChar = textString[ci - 1];
            const kerning = otFont.getKerningValue(otFont.charToGlyph(prevChar), glyph);
            xPos += kerning * (fontSize / otFont.unitsPerEm);
        }
        charBounds.push({ char, minX: xPos, maxX: xPos + advance });
        xPos += advance;
    }
    // Detect floating dots and find their supports
    const supports = [];
    const shapeBounds = shapes.map((s) => ({ shape: s, bounds: getShapeBounds(s) }));
    const areas = shapeBounds.map((sb) => {
        const b = sb.bounds;
        return (b.maxX - b.minX) * (b.maxY - b.minY);
    });
    const avgArea = areas.reduce((a, b) => a + b, 0) / areas.length;
    const dotThreshold = avgArea * 0.25;
    for (let i = 0; i < shapeBounds.length; i++) {
        const dot = shapeBounds[i];
        const dotArea = areas[i];
        if (dotArea > dotThreshold)
            continue;
        const dotCenterX = dot.bounds.centerX;
        const dotCenterY = dot.bounds.centerY;
        const dotBottom = dot.bounds.minY;
        const dotWidth = dot.bounds.maxX - dot.bounds.minX;
        const dotHeight = dot.bounds.maxY - dot.bounds.minY;
        // Apostrophes and quotes: a gusset (web) from the mark's lower end to the nearest side of
        // the letter just before or after it, not a stick and not a leg down to the base. Same
        // half depth as an i-dot bridge. Built as the convex hull of the mark's bottom edge and the
        // nearby edge of the neighbour, pushed slightly into the neighbour so the shells union.
        if (QUOTE_CHARS.includes(textString[shapeGlyph[i]] ?? '')) {
            const g = shapeGlyph[i];
            const own = densify(shapes[i].getPoints(50));
            const ownBottom = own.filter((q) => q.y <= dot.bounds.minY + dotHeight * 0.08);
            // Nearest neighbour only (the letter just before or after).
            let bestD = Infinity;
            let bestJ = -1;
            let ownNear = own[0];
            let nbTop = own[0];
            const cand = [];
            for (let j = 0; j < shapes.length; j++) {
                if (Math.abs(shapeGlyph[j] - g) !== 1)
                    continue;
                for (const q of densify(shapes[j].getPoints(100))) {
                    let d = Infinity;
                    let an = ownBottom[0];
                    for (const a of ownBottom) {
                        const dd = a.distanceTo(q);
                        if (dd < d) {
                            d = dd;
                            an = a;
                        }
                    }
                    if (d < bestD) {
                        bestD = d;
                        bestJ = j;
                        ownNear = an;
                        nbTop = q;
                    }
                    cand.push({ q, d, j });
                }
            }
            if (bestJ >= 0) {
                // The web: a fillet from the mark's lower end to the neighbour's side.
                //   lower edge: a convex arc from the mark's lowest point down the neighbour's side
                //   top edge:   a small concave cove from the mark's near corner to the neighbour's top corner
                const ownC = new THREE.Vector2(dot.bounds.centerX, dot.bounds.centerY);
                const nbC = (() => {
                    const nb = getShapeBounds(shapes[bestJ]);
                    return new THREE.Vector2(nb.centerX, nb.centerY);
                })();
                const inset = (pt, toward, k) => pt.clone().add(toward.clone().sub(pt).normalize().multiplyScalar(k));
                const L = inset(own.reduce((m, q) => (q.y < m.y ? q : m), own[0]), ownC, dotWidth * 0.06);
                const R = inset(ownNear, ownC, dotWidth * 0.06);
                const dropMinY = dot.bounds.minY - dotHeight * 0.85;
                let low = nbTop;
                for (const { q, d, j } of cand) {
                    if (j !== bestJ || d > dotHeight * 1.5 || q.y < dropMinY)
                        continue;
                    if (q.y < low.y)
                        low = q;
                }
                const into = (q) => inset(q, nbC, dotWidth * 0.1);
                const Ql = into(low);
                const Qt = into(nbTop);
                const quad = (p0, c, p1, n = 14) => Array.from({ length: n + 1 }, (_, k) => {
                    const t = k / n;
                    return new THREE.Vector2((1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * c.x + t * t * p1.x, (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * c.y + t * t * p1.y);
                });
                // control point: chord midpoint pushed perpendicular, toward/away from `ref`
                const ctrl = (p0, p1, ref, k) => {
                    const mid = p0.clone().add(p1).multiplyScalar(0.5);
                    const chord = p1.clone().sub(p0);
                    let n = new THREE.Vector2(-chord.y, chord.x).normalize();
                    if (n.dot(ref.clone().sub(mid)) < 0)
                        n = n.negate();
                    return mid.addScaledVector(n, chord.length() * k);
                };
                const web = new THREE.Vector2().add(L).add(R).add(Qt).add(Ql).multiplyScalar(0.25);
                const lower = quad(L, ctrl(L, Ql, web, -0.3), Ql); // bows away from the web's centre
                const cove = quad(Qt, ctrl(Qt, R, web, 0.5), R); // dips into the web
                const poly = [...lower, ...cove];
                supports.push({
                    dotBottom: new THREE.Vector2(),
                    stemTop: new THREE.Vector2(),
                    width: 0,
                    polygon: poly
                });
                continue;
            }
        }
        let charMinX = -Infinity;
        let charMaxX = Infinity;
        for (const cb of charBounds) {
            if (dotCenterX >= cb.minX && dotCenterX <= cb.maxX) {
                charMinX = cb.minX;
                charMaxX = cb.maxX;
                break;
            }
        }
        const maxVerticalDist = Math.max(dotHeight * 6, dotWidth * 6);
        // Prefer the rest of the dot's own glyph (the i's stem); fall back to whatever lies
        // below it within the character's advance (dots that are glyphs of their own).
        let allOtherPoints = [];
        for (let j = 0; j < shapes.length; j++) {
            if (j === i || shapeGlyph[j] !== shapeGlyph[i])
                continue;
            for (const pt of shapes[j].getPoints(100)) {
                if (pt.y < dotBottom && dotBottom - pt.y <= maxVerticalDist) {
                    allOtherPoints.push({ x: pt.x, y: pt.y });
                }
            }
        }
        if (allOtherPoints.length === 0) {
            allOtherPoints = [];
            for (let j = 0; j < shapes.length; j++) {
                if (j === i)
                    continue;
                for (const pt of shapes[j].getPoints(100)) {
                    if (pt.y < dotBottom && pt.x >= charMinX && pt.x <= charMaxX) {
                        allOtherPoints.push({ x: pt.x, y: pt.y });
                    }
                }
            }
        }
        let globalHighestY = -Infinity;
        for (const pt of allOtherPoints) {
            if (dotBottom - pt.y <= maxVerticalDist && pt.y > globalHighestY) {
                globalHighestY = pt.y;
            }
        }
        const topThreshold = globalHighestY - (dotBottom - globalHighestY) * 0.15;
        const topPoints = [];
        for (const pt of allOtherPoints) {
            if (pt.y < topThreshold)
                continue;
            if (dotBottom - pt.y > maxVerticalDist)
                continue;
            topPoints.push(pt);
        }
        if (topPoints.length > 0) {
            let minX = Infinity;
            let maxX = -Infinity;
            let avgY = 0;
            for (const pt of topPoints) {
                minX = Math.min(minX, pt.x);
                maxX = Math.max(maxX, pt.x);
                avgY += pt.y;
            }
            avgY /= topPoints.length;
            const centerX = (minX + maxX) / 2;
            const stemWidth = maxX - minX;
            const supportWidth = Math.min(dotWidth, stemWidth);
            const dirX = centerX - dotCenterX;
            const dirY = avgY - dotCenterY;
            const dirLen = Math.sqrt(dirX * dirX + dirY * dirY);
            const normX = dirX / dirLen;
            const normY = dirY / dirLen;
            const dotRadius = Math.min(dotWidth, dotHeight) / 2;
            const dotConnectionX = dotCenterX + normX * dotRadius * 0.5;
            const dotConnectionY = dotCenterY + normY * dotRadius * 0.5;
            const overlapAmount = stemWidth * 0.5;
            const stemConnectionX = centerX + normX * overlapAmount;
            const stemConnectionY = avgY + normY * overlapAmount;
            supports.push({
                dotBottom: new THREE.Vector2(dotConnectionX, dotConnectionY),
                stemTop: new THREE.Vector2(stemConnectionX, stemConnectionY),
                width: supportWidth
            });
        }
    }
    return {
        geometry: new THREE.ExtrudeGeometry(shapes, {
            depth: TEXT_DEPTH,
            bevelEnabled: false,
            curveSegments: 12
        }),
        supports
    };
}
/**
 * Build a nameplate for `text` in an opentype.js font. Returns null for empty text or a font
 * with no outlines for it. Geometry is in preview units (see UNIT_MM).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildNameplate(otFont, text) {
    if (!text)
        return null;
    const fontSize = FONT_SIZE;
    const textResult = createTextGeometry(otFont, text, fontSize);
    if (!textResult)
        return null;
    const { geometry: textGeometry, supports } = textResult;
    const scaleFactor = SCENE_SCALE;
    textGeometry.scale(scaleFactor, scaleFactor, 1);
    textGeometry.computeBoundingBox();
    const bbox = textGeometry.boundingBox;
    const centerX = -0.5 * (bbox.max.x - bbox.min.x);
    const centerY = -0.5 * (bbox.max.y - bbox.min.y);
    textGeometry.translate(centerX, centerY, 0);
    textGeometry.computeBoundingBox();
    const centeredBbox = textGeometry.boundingBox;
    const supportDepth = TEXT_DEPTH / 2;
    const supportGeometries = [];
    for (const support of supports) {
        if (support.polygon) {
            const shape = new THREE.Shape(support.polygon.map((q) => new THREE.Vector2(q.x * scaleFactor + centerX, q.y * scaleFactor + centerY)));
            supportGeometries.push(new THREE.ExtrudeGeometry(shape, { depth: supportDepth, bevelEnabled: false }));
            continue;
        }
        const dotX = support.dotBottom.x * scaleFactor + centerX;
        const dotY = support.dotBottom.y * scaleFactor + centerY;
        const stemX = support.stemTop.x * scaleFactor + centerX;
        const stemY = support.stemTop.y * scaleFactor + centerY;
        const supportWidth = support.width * scaleFactor;
        const dx = stemX - dotX;
        const dy = stemY - dotY;
        const length = Math.sqrt(dx * dx + dy * dy);
        const perpX = (-dy / length) * (supportWidth / 2);
        const perpY = (dx / length) * (supportWidth / 2);
        const supportShape = new THREE.Shape();
        supportShape.moveTo(dotX - perpX, dotY - perpY);
        supportShape.lineTo(stemX - perpX, stemY - perpY);
        supportShape.lineTo(stemX + perpX, stemY + perpY);
        supportShape.lineTo(dotX + perpX, dotY + perpY);
        supportShape.closePath();
        supportGeometries.push(new THREE.ExtrudeGeometry(supportShape, { depth: supportDepth, bevelEnabled: false }));
    }
    // Base plate
    const basePadding = 0.2;
    const baseBottomThickness = 0.1;
    const baseOverlap = 0.01;
    const sampleResolution = 0.02;
    const positionAttribute = textGeometry.getAttribute('position');
    const frontVertices = [];
    for (let i = 0; i < positionAttribute.count; i++) {
        if (positionAttribute.getZ(i) < 0.05) {
            frontVertices.push({ x: positionAttribute.getX(i), y: positionAttribute.getY(i) });
        }
    }
    const startX = centeredBbox.min.x - basePadding;
    const endX = centeredBbox.max.x + basePadding;
    const baseWidth = endX - startX;
    const tooWide = baseWidth / BASE_DEPTH > MAX_WIDTH_RATIO;
    const bottomProfile = [];
    for (let x = startX; x <= endX; x += sampleResolution) {
        const tolerance = sampleResolution * 2;
        const nearbyVertices = frontVertices.filter((v) => Math.abs(v.x - x) < tolerance);
        if (nearbyVertices.length > 0) {
            const minY = Math.min(...nearbyVertices.map((v) => v.y));
            bottomProfile.push({ x, y: minY + baseOverlap, hasGeometry: true });
        }
        else {
            bottomProfile.push({ x, y: 0, hasGeometry: false });
        }
    }
    const baselineY = centerY;
    const maxBaseHeight = baselineY + 0.02;
    for (let i = 0; i < bottomProfile.length; i++) {
        if (!bottomProfile[i].hasGeometry) {
            let leftY = maxBaseHeight;
            let rightY = maxBaseHeight;
            for (let j = i - 1; j >= 0; j--) {
                if (bottomProfile[j].hasGeometry) {
                    leftY = bottomProfile[j].y;
                    break;
                }
            }
            for (let j = i + 1; j < bottomProfile.length; j++) {
                if (bottomProfile[j].hasGeometry) {
                    rightY = bottomProfile[j].y;
                    break;
                }
            }
            bottomProfile[i].y = Math.min(Math.max(leftY, rightY), maxBaseHeight);
        }
    }
    for (let i = 0; i < bottomProfile.length; i++) {
        if (bottomProfile[i].y > maxBaseHeight) {
            bottomProfile[i].y = maxBaseHeight;
        }
    }
    const smoothedProfile = [];
    const smoothWindow = 3;
    for (let i = 0; i < bottomProfile.length; i++) {
        let sumY = 0;
        let count = 0;
        for (let j = Math.max(0, i - smoothWindow); j <= Math.min(bottomProfile.length - 1, i + smoothWindow); j++) {
            sumY += bottomProfile[j].y;
            count++;
        }
        smoothedProfile.push({ x: bottomProfile[i].x, y: sumY / count });
    }
    const absoluteMinY = Math.min(...smoothedProfile.map((p) => p.y));
    const baseShape = new THREE.Shape();
    const baseBottom = absoluteMinY - baseBottomThickness;
    const curveWidth = 0.04;
    const leftX = smoothedProfile[0].x;
    const rightX = smoothedProfile[smoothedProfile.length - 1].x;
    const topRightY = smoothedProfile[smoothedProfile.length - 1].y;
    let rightCurveIndex = smoothedProfile.length - 1;
    for (let i = smoothedProfile.length - 1; i >= 0; i--) {
        if (smoothedProfile[i].x <= rightX - curveWidth) {
            rightCurveIndex = i;
            break;
        }
    }
    let leftCurveIndex = 0;
    for (let i = 0; i < smoothedProfile.length; i++) {
        if (smoothedProfile[i].x >= leftX + curveWidth) {
            leftCurveIndex = i;
            break;
        }
    }
    const rightCurveY = smoothedProfile[rightCurveIndex].y;
    const leftCurveY = smoothedProfile[leftCurveIndex].y;
    baseShape.moveTo(leftX + curveWidth, baseBottom);
    baseShape.lineTo(rightX - curveWidth, baseBottom);
    baseShape.quadraticCurveTo(rightX, baseBottom, rightX, baseBottom + curveWidth);
    baseShape.lineTo(rightX, topRightY - curveWidth);
    baseShape.quadraticCurveTo(rightX, topRightY, rightX - curveWidth, rightCurveY);
    for (let i = rightCurveIndex; i >= leftCurveIndex; i--) {
        baseShape.lineTo(smoothedProfile[i].x, smoothedProfile[i].y);
    }
    baseShape.quadraticCurveTo(leftX, leftCurveY, leftX, leftCurveY - curveWidth);
    baseShape.lineTo(leftX, baseBottom + curveWidth);
    baseShape.quadraticCurveTo(leftX, baseBottom, leftX + curveWidth, baseBottom);
    baseShape.closePath();
    const base = new THREE.ExtrudeGeometry(baseShape, { depth: BASE_DEPTH, bevelEnabled: false });
    return { text: textGeometry, supports: supportGeometries, base, tooWide };
}
