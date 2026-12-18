# @joyautomation/nameplate

Geometry for 3D-printed nameplates: raised text on a base plate, with bridges for floating dots and gussets for
apostrophes. It also holds the print-size rule, the plate fonts and a Svelte 5 preview. The same code draws the
browser preview and builds the printed mesh, so what a customer previews is what gets printed.

## Install

From a git tag (no registry, no token):

```json
"@joyautomation/nameplate": "github:joyautomation/nameplate#v0.1.0"
```

Peer dependencies: `three` (^0.181, which pins the geometry) and `opentype.js` (^1.3.4); `svelte` (^5) only
for the preview. opentype.js 1.x ships no types: add `declare module 'opentype.js';` to a `.d.ts` in your app.

## Entry points

| Import | What | Runs in |
| --- | --- | --- |
| `@joyautomation/nameplate` | `buildNameplate`, `sitePlate`, `NAMEPLATE_FONTS`, `resolveFontName`, `MAX_WIDTH_MM`, `UNIT_MM`, `PRINT_RULES`, `printFit`, `PLA_BASIC`, `resolveColor` | anywhere |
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
