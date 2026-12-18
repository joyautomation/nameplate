/**
 * Absolute path of the package's fonts/ folder. Found next to this module (dist/ or src/lib/), or, when a
 * bundler has inlined this module elsewhere, through the installed package in node_modules.
 */
export declare function fontDir(): string;
/** Path of one font file. Only the files in NAMEPLATE_FONTS, so no caller can read a file of its choosing. */
export declare function fontPath(file: string): string;
/** The bytes of a font file (a value of NAMEPLATE_FONTS), ready for opentype.parse. */
export declare function readFontFile(file: string): Promise<ArrayBuffer>;
export declare function readFontFileSync(file: string): ArrayBuffer;
