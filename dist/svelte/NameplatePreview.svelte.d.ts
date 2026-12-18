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
    onExportSTL?: (exportFn: () => Promise<void>) => void;
    onSnapshotReady?: (snapshotFn: () => string) => void;
    onTooWide?: (tooWide: boolean) => void;
    /** URL the browser fetches a font file from (a value of NAMEPLATE_FONTS). The app serves the files in
     *  this package's fonts/ folder; the default expects them at /fonts/. */
    fontUrl?: (file: string) => string;
};
declare const NameplatePreview: import("svelte").Component<$$ComponentProps, {}, "">;
type NameplatePreview = ReturnType<typeof NameplatePreview>;
export default NameplatePreview;
