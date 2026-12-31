# Trash Browser 0.3
Independent Windows browser experiment. Trash/WASM for text layout, Node for networking and CSS boxes, QuickJS/WASM for isolated scripting, and Python/Tk for the native window. No Chromium/WebView.

## Run
Install Node 24 and Python 3.11 with Tk. Run:
```sh
npm ci --ignore-scripts --no-audit --no-fund
python -m pip install --target pydeps Pillow==13.0.0
npm start
```
On Windows use start.cmd if Python is installed in its usual per-user directory.

## Implementation
- Public HTTPS resources, decoded PNG/JPEG/WebP via Pillow, bounded downloads and private-network resource protection.
- Partial CSS layout, basic flex/grid, positioning, typography, and native controls.
- Bounded QuickJS classic scripts and static relative ES module imports; basic DOM, events, timers and same-origin GET requests.
- Tabs, navigation, history and DuckDuckGo search.

## Verification
`npm test` runs seven local tests; `node test-r3.cjs --live` additionally checks real Wikipedia and MDN's interactive number guessing page. `python smoke-ui-r3.py "C:\Program Files\nodejs\node.exe"` verifies those two public sites in the native Windows Tk window. Both native checks passed on Dec 31, 2026.

This is not a complete browser engine. Modern CSS/DOM/JavaScript APIs, dynamic module import, advanced rendering, complex sites, secure authentication and media are not fully supported. Wikipedia's homepage renders images and CSS but some scripts still report errors; GitHub is not fully compatible. Avoid sensitive browsing with this prototype.
