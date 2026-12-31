# Trash Browser 0.6
An independent experimental Windows browser: Trash/WASM text segmentation, our partial HTML/CSS layout and renderer, isolated QuickJS/WASM JavaScript with browser API adapters, Python/Tk native shell. No Chromium, Gecko, Servo or embedded system web engine. The separate resvg WASM component rasterizes static SVGs.

## Run
Install Node 24 and Python 3.11 with Tk. Then:
```sh
npm ci --ignore-scripts --no-audit --no-fund
python -m pip install --target pydeps Pillow==13.0.0
npm start
```
On Windows, start.cmd locates the usual per-user Python.

## 0.6
- HTML parser repairs common omitted closing tags, table structures and decodes 2,231 named character references; resource gathering ignores inert templates.
- More CSS selectors, layers, variables, media conditions, shorthand, inline images, table/grid widths, line heights and responsive image prioritization.
- Guest DOM insertion, fragments, templates, custom elements, mutation observers and input/change/capture/bubble events; URL, module metadata, static/literal dynamic imports, text encoding and abort support. Bounded memory and runtime.
- Native checkbox/radio and GET form behavior; bounded recent back/forward live realm retention.
- HTTP asset cache partitioned by document origin, gzip/br/deflate, CSS imports/base resolution, no-store honored; cross-origin guest redirects rejected, public-resource DNS guard retained. No persistent authenticated browsing.

## Verification
Six automated test suites (14 prior checks, 19 selector/cascade assertions, extended DOM fixture, five integrated HTTP/data/navigation checks). Actual Windows native Wikipedia and interactive MDN checks passed. GitHub native check: 16,785 rules, 120 acquired image assets, 43 actual canvas images, repository title visible at y132, controls and file list visible; several JS bundles still require Blob and other browser APIs. Independent cloud QA verified actual GitHub link navigation and Back retaining JS, Wikipedia and MDN; DuckDuckGo search challenge was not bypassed. These are limited verified results, not full web conformance.
Do not use this experimental browser for credentials, payment or sensitive accounts. Full browser security, CSS/HTML/JS standards, multimedia, canvas and WebGL remain incomplete. Previous releases are retained.
