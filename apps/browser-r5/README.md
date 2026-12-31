# Trash Browser 0.5
Independent experimental Windows browser: Trash/WASM text segmentation, own partial CSS box renderer, isolated QuickJS/WASM JavaScript and Python/Tk native interface. No Chromium or Chromium WebView.

## Install
Node 24, Python 3.11 with Tk. In this folder:
```sh
npm ci --ignore-scripts --no-audit --no-fund
python -m pip install --target pydeps Pillow==13.0.0
npm start
```
On Windows, start.cmd locates Python in the usual per-user location. Browser command accepts an optional public URL.

## 0.5 changes
- Expanded CSS processing, sibling and compound pseudo-selectors, accessible collapsed menus, better intrinsic flex sizing and percent-height handling.
- A real GitHub repository renders its header and title in the first 500px; original logo appears in README.

## 0.4 foundations
- Bounded, concurrent external downloads and retry for transient network failures.
- CSS custom properties, attribute selectors, simple pseudo-classes, media/box backgrounds, flex/grid subset.
- Picture/srcset/lazy/data raster images, intrinsic image dimensions, static inline and external SVG rasterized through resvg WASM.
- Indexed guest DOM selectors, URL/SearchParams, performance timing, AbortSignal/AbortController, bounded module graphs, import maps, static/literal dynamic imports and module metadata. Guest network remains limited to same-origin GET; public cross-origin scripts/assets stay bounded.
- Text parsing and segmentation use the Trash WASM engine. Other components are explicitly named, not claimed to be rewritten in Trash.

## Verification
npm test: 14 automated checks in two suites. Windows native Wikipedia homepage and real MDN interactive number guessing page independently passed. GitHub native window fetched 14304 CSS rules, 51 image resources, and drew four image objects (hidden navigation panels are not painted) in the canvas; modern GitHub JavaScript still hits unsupported or timed-out APIs. This does **not** establish full compatibility or visual parity. Use only public, non-sensitive sites, not banking, credentials, or personal account browsing.

The browser still lacks complete HTML5/CSS layout, DOM/Web APIs, secure full browser sessions, multimedia, canvas/WebGL, and standards conformance. Preserve 0.3 and 0.4 as an independent historical version.
