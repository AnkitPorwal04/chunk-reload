# Post-deploy chunk reload in Chromium

From the repository root, with Node.js 22.12 or newer:

```sh
npm ci
cd e2e
npm ci
npx playwright install chromium
npm test
```

On Linux, use `npx playwright install --with-deps chromium` if system libraries
are missing. Leave port 4173 free for the local Vite preview server.

The fixture builds the local `chunk-reload` package and bundles an app with
a separate lazy chunk. Each test opens a fresh browser context. Playwright
intercepts just the lazy chunk: a 404 or a 200 HTML response on the initial
visit must recover on one reload, while a persistent 404 must reach the app's
error handler instead of reloading again. No browser dependencies are needed
for the root `npm test`.

The Webpack fixture builds production bundles with `chunk-reload/webpack` and
`html-webpack-plugin`, then switches a local server from one output directory
to the other. It checks the actual 404, the one reload and successful retry,
and separately tests a chunk missing from the same deploy on both attempts.

The Vite deploy-swap fixture builds two real production bundles using
`chunk-reload/vite`, then switches the local server's document root. It verifies
the stale hashed chunk's 404 and `vite:preloadError`, one reload into the new
deploy ID, a successful retry, and a subsequent genuinely missing chunk
that reaches the app's error handler without reloading again.

The esbuild deploy-swap fixture builds two minified, code-split ESM deployments
using `chunk-reload/esbuild`. It follows the injected window deploy ID through
a real stale-chunk 404 and one reload, checks a successful retry, and verifies
that a persistently missing chunk on the same deploy cannot reload again.
