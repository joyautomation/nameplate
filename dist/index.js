// Core: nameplate geometry, the print-size rule and colours. No DOM, no file system, no Svelte, so it runs in a
// browser, on a server or in a headless print build. Parse fonts with opentype.js and pass them in.
export * from './geometry.js';
export * from './plate.js';
export * from './fit.js';
export * from './limits.js';
export * from './colors.js';
