# @joyautomation/nameplate

Geometry for 3D-printed nameplates: raised text on a base plate, with bridges for floating dots and gussets for
apostrophes. It also holds the print-size rule, the plate fonts and a Svelte 5 preview. The same code draws the
browser preview and builds the printed mesh, so what a customer previews is what gets printed.

## Install

From a git tag (no registry, no token):

```json
"@joyautomation/nameplate": "github:joyautomation/nameplate#v0.2.0"
```

Peer dependencies: `three` (^0.181, which pins the geometry) and `opentype.js` (^1.3.4); `svelte` (^5) only
for the preview. opentype.js 1.x ships no types: add `declare module 'opentype.js';` to a `.d.ts` in your app.

## Entry points

| Import | What | Runs in |
| --- | --- | --- |
| `@joyautomation/nameplate` | `buildNameplate`, `sitePlate`, `NAMEPLATE_FONTS`, `resolveFontName`, `MAX_WIDTH_MM`, `UNIT_MM`, `PRINT_RULES`, `printFit`, `PLATE_LIMITS`, `BEDS`, `plateFit`, `bedAngle`, `nameplateSizeMm`, `PLA_BASIC`, `resolveColor` | anywhere |
| `@joyautomation/nameplate/fonts` | `fontDir`, `fontPath`, `readFontFile`, `readFontFileSync`: the font bytes from disk | Node |
| `@joyautomation/nameplate/svelte` | `NameplatePreview` (three.js scene, STL export, snapshot) | browser |
| `@joyautomation/nameplate/fonts/<file>` | the font files themselves, e.g. for a route or a build step that serves them | — |

```ts
import opentype from 'opentype.js';
import { NAMEPLATE_FONTS, sitePlate, printFit } from '@joyautomation/nameplate';
import { readFontFileSync } from '@joyautomation/nameplate/fonts';

const font = opentype.parse(readFontFileSync(NAMEPLATE_FONTS.Lobster));
const plate = sitePlate(font, 'Hello'); // mesh in mm, siteSize, tooWide
const fit = printFit(plate!.siteSize.x, plate!.siteSize.y); // scale, angleDeg, reason
```

### Size limits (`plateFit`)

`plateFit(L, h)` sizes a plate whose site-size footprint is L x h mm under `PLATE_LIMITS`: always 1 in (25.4 mm)
deep, at most 15 in (381 mm) wide, with no height limit, as long as it fits the bed (default `BEDS.h2dOneNozzle`,
325 x 320 mm: what one nozzle of a Bambu H2D reaches), diagonally if needed.

- A plate over 381 mm long is shrunk to 381 mm (reason `'max length'`).
- A short word (under 230 mm at site size) is scaled up toward 230 mm, at most 1.5x (`'short word'`). Printed length
  never falls as the site length grows. The boost gives way to the bed (`'bed'`), never below 1x.
- A plate that does not fit the bed at its width (site size, or shrunk to 381 mm) is shrunk until it fits
  (`'too tall'`), never refused (v0.4.0; v0.3.0 refused it). At 381 mm wide that is a plate over about 66 mm tall.
  15 x 2.5 in fits the H2D only at about 44 deg. Every plate v0.3.0 accepted keeps its scale and angle.
- There is no minimum letter height. Designers warn instead: `letterHeightMm(otFont, fit.scale)` is how tall the
  capitals print, and `shortLetters(fit, letterMm)` is true under `SHORT_LETTER_MM` (1 in) or for a `'too tall'`
  plate. Show `SHORT_LETTER_HINT` ("Single words tend to produce better results").

```ts
const fit = plateFit(plate!.siteSize.x, plate!.siteSize.y);
console.log(fit.scale, fit.mm, fit.angleDeg, fit.reason);
const warn = shortLetters(fit, letterHeightMm(font, fit.scale));
```

The limits are opt-in: `printFit`, `PRINT_RULES` and `MAX_WIDTH_MM` (and the preview's `onTooWide`) keep the older
rule (300 mm site width, 300 x 320 bed) for callers that have not moved. The preview reports `plateFit` (with `letterMm` and `shortLetters`) through
`onFit` (props `limits` and `bed` override the defaults) and, with `onFit`, draws the plate as printed: length and
height scaled by the fit, depth kept at 1 in (`asPrinted` turns this on or off). Its STL export stays at site size.

The preview fetches fonts in the browser from `fontUrl(file)`, which defaults to `/fonts/${file}`. Serve the files
in this package's `fonts/` folder there, or pass a `fontUrl` that points where you do serve them.

## Develop

```sh
pnpm install
pnpm test            # geometry against test/baseline.json, fonts
pnpm test:browser    # the Svelte preview in headless Chromium (WebGL)
pnpm check
pnpm build           # svelte-package -> dist/ (committed), then publint
```

`dist/` is committed so a git install needs no build step. After changing `src/lib`, run `pnpm build` and commit
`dist/` with it; `pnpm verify:dist` fails if they differ. `test/baseline.json` holds sizes, fits and vertex
hashes the geometry must keep; regenerate it only for an intended geometry change.

## Licence

No licence has been chosen for this package's code yet. Until one is added it is all rights reserved: the source is
public to read, but there is no permission to copy, modify or redistribute it.

The fonts in `fonts/` are Google Fonts (via Fontsource) under their own licences. Each one's licence text is in
`fonts/licenses/`:

| File | Font | Copyright | Licence |
| --- | --- | --- | --- |
| bangers.woff | Bangers | 2010 The Bangers Project Authors | SIL OFL 1.1 |
| creepster.woff | Creepster | 2011 Font Diner, Inc | SIL OFL 1.1 |
| dancing-script.woff | Dancing Script | 2016 The Dancing Script Project Authors | SIL OFL 1.1 |
| lobster.woff | Lobster | 2010 The Lobster Project Authors | SIL OFL 1.1 |
| mochiy-pop-one.woff | Mochiy Pop One | 2020 The MochiyPop Project Authors | SIL OFL 1.1 |
| pacifico.woff | Pacifico | 2018 The Pacifico Project Authors | SIL OFL 1.1 |
| permanent-marker.woff | Permanent Marker | 2010 Font Diner, Inc | Apache 2.0 |
| roboto.woff | Roboto | 2011 The Roboto Project Authors | SIL OFL 1.1 |
