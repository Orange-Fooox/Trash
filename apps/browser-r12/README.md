# Trash Browser 0.12
An independent experimental Windows browser: Trash/WASM text segmentation, our partial HTML/CSS layout and renderer, isolated QuickJS/WASM JavaScript with browser API adapters, Python/Tk native shell. No Chromium, Gecko, Servo or embedded system web engine. The separate resvg WASM component rasterizes static SVGs.

## Run
Install Node 24 and Python 3.11 with Tk. Then:
```sh
npm ci --ignore-scripts --no-audit --no-fund
python -m pip install --target pydeps Pillow==13.0.0
npm start
```
On Windows, start.cmd locates the usual per-user Python.

## 0.12
- Stable R11 JavaScript runtime retained. Experimental diagnostic/index changes are not included until page close is verified.
- Reserve known image dimensions while loading, retain alt metadata and links without overlapping text.
- Bounded concurrent HTTP resources with script priority and canceled queued requests; original SVG raster phase and image budgets preserved.

## 0.11
- Partial real Shadow DOM: open/closed roots, named/default slots and fallback, scoped selectors, slot redistribution, composed click retargeting, closed event paths. No fake attachInternals; advanced shadow selectors and manual slot assignment remain unsupported.

## 0.10
- Activate HTML/CSS/JavaScript interaction while media continues loading. Aborted or failed media does not destroy the page realm; history preserves interaction.
- Improved intrinsic sizing (buttons), pixel wrapping and flex-flow parsing.

## 0.9
- Show received HTML before slow styles, scripts and images; cancellable navigation with a bounded concurrent resource queue. Controls activate after the document settles in this version.
- Real ResizeObserver uses measured content and border boxes and only reports changes; scroll alone does not trigger resize.

## 0.8
- Measured document node geometry, viewport-relative getBoundingClientRect and bounded IntersectionObserver with real scroll, threshold crossings and root margins. Geometry reflects the last layout; overflow clipping and fixed positioning are incomplete.
- Flex layout respects nested intrinsic minima, margins, grow/shrink and vertical alignment.

## 0.7
- Blob, File, FormData, Request, Response and Headers; bounded object URLs and same-origin read-only guest fetch.
- Dynamic external scripts with bounded loading, integrity checking and load/error events.
- CSS background images, box-sizing, borders, radius, native inline controls and button icons.

## 0.6
- HTML parser repairs common omitted closing tags, table structures and decodes 2,231 named character references; resource gathering ignores inert templates.
- More CSS selectors, layers, variables, media conditions, shorthand, inline images, table/grid widths, line heights and responsive image prioritization.
- Guest DOM insertion, fragments, templates, custom elements, mutation observers and input/change/capture/bubble events; URL, module metadata, static/literal dynamic imports, text encoding and abort support. Bounded memory and runtime.
- Native checkbox/radio and GET form behavior; bounded recent back/forward live realm retention.
- HTTP asset cache partitioned by document origin, gzip/br/deflate, CSS imports/base resolution, no-store honored; cross-origin guest redirects rejected, public-resource DNS guard retained. No persistent authenticated browsing.

## Verification
Twenty local automated suites pass, including real HTTP resources, CSS geometry, dynamic scripts, Blob/File and Fetch API checks. Live GitHub still needs further APIs and layout fixes; the engine is not a complete web standards implementation.
Do not use this experimental browser for credentials, payment or sensitive accounts. Full browser security, CSS/HTML/JS standards, multimedia, canvas and WebGL remain incomplete. Previous releases are retained.
