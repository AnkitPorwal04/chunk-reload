import { createHash } from "node:crypto";
import type { IndexHtmlTransformContext, Plugin } from "vite";

export interface ChunkReloadPluginOptions {
  deployId?: string;
  install?: boolean;
  enabled?: boolean;
}

type Bundle = NonNullable<IndexHtmlTransformContext["bundle"]>;

function fingerprint(bundle: Bundle): string {
  const hash = createHash("sha256");
  for (const name of Object.keys(bundle).sort()) {
    // Vite emits each HTML page after transforming it; don't let page order
    // affect the shared ID. HTML-only releases can supply a deploy ID.
    if (name.endsWith(".html")) continue;
    const output = bundle[name];
    const content = output.type === "chunk" ? output.code : output.source;
    hash.update(JSON.stringify([name, Buffer.byteLength(content)]));
    hash.update(content);
  }
  return hash.digest("hex").slice(0, 16);
}

/** Wire chunk-reload into client HTML built by Vite. */
export function chunkReloadPlugin(
  { deployId, install = true, enabled = true }: ChunkReloadPluginOptions = {},
): Plugin[] {
  if (!enabled) return [];

  const apply: Plugin["apply"] = (config, env) =>
    env.command === "build" && !env.isSsrBuild && !config.build?.ssr;
  const plugins: Plugin[] = [{
    name: "chunk-reload:deploy-id",
    apply,
    transformIndexHtml: {
      order: "post",
      handler(_html, { bundle }) {
        const id = deployId?.trim() ? deployId : bundle && fingerprint(bundle);
        if (!id) return;
        // Vite serializes and escapes HTML tag descriptor attributes.
        return [{ tag: "meta", attrs: { name: "deploy-id", content: id }, injectTo: "head-prepend" }];
      },
    },
  }];

  if (install) {
    plugins.push({
      name: "chunk-reload:install",
      apply,
      transformIndexHtml: {
        order: "pre",
        handler() {
          // Vite bundles this inline module along with the HTML entry.
          return [{
            tag: "script",
            attrs: { type: "module" },
            children: 'import "chunk-reload/install";',
            injectTo: "head",
          }];
        },
      },
    });
  }

  return plugins;
}
