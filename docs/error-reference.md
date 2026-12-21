# Chunk-load error reference

Use the console message to identify the failure, then check how the browser
delivers the underlying error. The event paths below are typical, not
guaranteed. A caught rejection does not fire `unhandledrejection`, and a
network or console diagnostic is not necessarily delivered as an error message.

| Console message or error name | Typical source | Typical event path | Default match |
| --- | --- | --- | --- |
| `Failed to fetch dynamically imported module: <url>` | Chrome / Edge (native dynamic import) | `unhandledrejection`; Vite may also dispatch `vite:preloadError` | Yes, message contains `Failed to fetch dynamically imported module` |
| `error loading dynamically imported module: <url>` | Firefox (native dynamic import) | `unhandledrejection`; Vite may also dispatch `vite:preloadError` | Yes, message contains `error loading dynamically imported module` |
| `Importing a module script failed.` | Safari (native dynamic import) | `unhandledrejection`; Vite may also dispatch `vite:preloadError` | Yes, message contains `Importing a module script failed` |
| `Loading chunk <id> failed.` or error name `ChunkLoadError` | Webpack JavaScript chunk loader | `unhandledrejection` for a failed lazy import; `error` if surfaced as an uncaught exception | Yes, by message substring or exact error name |
| `Loading CSS chunk <id> failed.` | Webpack mini-css-extract-plugin | `unhandledrejection` for a failed lazy import | Yes, message contains `Loading CSS chunk` |
| `Loading css chunk <id> failed.` | Webpack built-in CSS loading | `unhandledrejection` for a failed lazy import | Yes, message contains `Loading css chunk` |
| `Unable to preload CSS for <url>` | Vite CSS preload helper | `vite:preloadError`; `unhandledrejection` if the failure also reaches an unhandled promise | Yes, message contains `Unable to preload CSS for` |
| `Failed to load chunk <path>` | Next.js with Turbopack | `unhandledrejection` for a failed lazy import; `error` if surfaced as an uncaught exception | Yes, message contains `Failed to load chunk` |
| `Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html".` | Browser diagnostic when a CDN or SPA fallback serves HTML for a module URL | The diagnostic may be console-only. A failed dynamic import commonly produces a separate `unhandledrejection`; a script load may surface a resource `error` instead. | MIME text alone: no. A separate rejection containing a default marker still matches. |

Default message matching is **case-sensitive** and looks for substrings, not
complete message templates. `ChunkLoadError` must match the error's `name`
exactly. The detector also checks supported wrappers (`error`, `reason`,
`payload`) and their `cause` chains. The `error` listener passes
`event.error ?? event.message`, the rejection listener passes `event.reason`,
and the Vite listener passes the event itself so the detector can read its
`payload`.

If an unmatched, app-specific error actually reaches a listener, supply a
custom `match` callback. Match a narrowly scoped signal you control rather than
all MIME errors. A callback cannot inspect a console-only diagnostic, and the
one-reload limit still applies.
