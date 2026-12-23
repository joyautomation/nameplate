import { type PlateLimits, type PreviewFit } from '../limits.js';
import type { Bed } from '../fit.js';
import '@fontsource/lobster';
import '@fontsource/permanent-marker';
import '@fontsource/pacifico';
import '@fontsource/mochiy-pop-one';
import '@fontsource/creepster';
import '@fontsource/dancing-script';
import '@fontsource/roboto';
import '@fontsource/bangers';
type $$ComponentProps = {
    text: string;
    font: string;
    colorHex: string;
    roughness?: number;
    /** Draw the plate as see-through filament tinted colorHex: the table shows through it. */
    translucent?: boolean;
    onExportSTL?: (exportFn: () => Promise<void>) => void;
    onSnapshotReady?: (snapshotFn: () => string) => void;
    /** Site size over MAX_WIDTH_MM (300 mm): the older rule, kept for callers that have not moved to onFit. */
    onTooWide?: (tooWide: boolean) => void;
    /** The plate's print fit under `limits` on `bed` (plateFit) with its printed letter height and whether the
     *  designer should warn (shortLetters), after every rebuild; null for empty text. */
    onFit?: (fit: PreviewFit | null) => void;
    limits?: PlateLimits;
    bed?: Bed;
    /** Draw the plate as printed: length and height scaled by the print fit, depth kept at 1 in. Default: on when
     *  onFit is given. Only the drawing (and the snapshot) changes; exportSTL still writes the site-size plate. */
    asPrinted?: boolean;
    /** URL the browser fetches a font file from (a value of NAMEPLATE_FONTS). The app serves the files in
     *  this package's fonts/ folder; the default expects them at /fonts/. */
    fontUrl?: (file: string) => string;
    /** The table's picture, if not the package's own oak. */
    woodUrl?: string;
};
declare const NameplatePreview: import("svelte").Component<$$ComponentProps, {}, "">;
type NameplatePreview = ReturnType<typeof NameplatePreview>;
export default NameplatePreview;
