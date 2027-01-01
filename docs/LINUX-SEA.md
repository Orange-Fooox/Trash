# Optional Linux x64 CLI executable

The small portable Node 24 JSONL package is still the recommended quick start.
The optional executable embeds Node.js 24.24.0 alongside the same Trash CLI;
it does not require an installed Node, npm or Python, but it is much larger
(about 124 MiB before compression) and requires compatible GNU/Linux x64
system libraries. It does **not** embed AI Shell or the native backend.
Windows, macOS and other Linux distributions are not certified by this check.

Build using a trusted Node.js v24.24.0 Linux x64 installation, with its
[complete official LICENSE](https://github.com/nodejs/node/blob/v24.24.0/LICENSE)
saved separately (includes dependency notices). The script checks the license
SHA-256; runtime provenance is the builder's responsibility.
The [Node SEA guide](https://nodejs.org/download/release/latest-v24.x/docs/api/single-executable-applications.html)
describes the supported injection process. The exact injector and transitive
dependency are locked, with lifecycle scripts disabled.

```sh
npm ci --prefix release/sea-tooling --ignore-scripts --no-audit --no-fund
mkdir -p dist
node release/build-sea.cjs dist/trash-linux-x64 /path/to/node-v24.24.0-LICENSE
node tests/sea-release.cjs dist/trash-linux-x64/trash
(cd dist/trash-linux-x64 && sha256sum -c SHA256SUMS)
tar -C dist -czf dist/trash-linux-x64.tar.gz trash-linux-x64
```

Extract the verified archive; keep its licenses and notices alongside the binary:

```sh
printf '{"action":"run","source":">42"}\n' | ./trash-linux-x64/trash
```

The output is JSON with `"output":["42"]`. Compiler request errors are JSON
responses; invalid startup settings exit 2. The verification relocates and
renames the executable into an empty folder with no external executables in
PATH, checks nine normal/limited JSONL requests byte-for-byte against the
source CLI, three invalid startup policies, and two malformed requests.
Build metadata records the exact runtime, CLI, license and executable hashes.
No claim of portability to every Linux distribution or reproducibility across
different Node runtime builds is made.
