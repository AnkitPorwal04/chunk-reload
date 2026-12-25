import { expect, test as base } from "@playwright/test";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { basename, join } from "node:path";
import { build } from "esbuild";
import { chunkReloadEsbuildPlugin } from "chunk-reload/esbuild";

async function buildDeploy(dir, id) {
  const { metafile } = await build({
    absWorkingDir: join(import.meta.dirname, "esbuild-app"),
    entryPoints: ["main.js"],
    outdir: dir,
    bundle: true,
    splitting: true,
    format: "esm",
    minify: true,
    metafile: true,
    entryNames: "[name]-[hash]",
    chunkNames: "[name]-[hash]",
    define: { DEPLOY_LABEL: JSON.stringify(id) },
    plugins: [chunkReloadEsbuildPlugin({ deployId: id })],
  });
  const outputs = Object.entries(metafile.outputs);
  const entry = basename(outputs.find(([, output]) => output.entryPoint === "main.js")[0]);
  const lazy = basename(outputs.find(([, output]) => output.entryPoint === "lazy.js")[0]);
  await writeFile(join(dir, "index.html"), `<!doctype html><html><head></head><body><button>Load</button><output></output><script type="module" src="/${entry}"></script></body></html>`);
  return { dir, id, lazy };
}

// Swap production output directories; the stale hashed URLs really are missing.
const test = base.extend({
  site: async ({}, use) => {
    let dir;
    const requests = [];
    const server = createServer(async (req, res) => {
      const path = new URL(req.url, "http://localhost").pathname;
      const name = path === "/" ? "index.html" : path.slice(1);
      let status = 404, body = "Not found";
      if (/^(index\.html|[\w.-]+\.js)$/.test(name)) {
        try {
          body = await readFile(join(dir, name));
          status = 200;
        } catch (error) {
          if (error.code !== "ENOENT") status = 500;
        }
      }
      requests.push({ path, status });
      res.writeHead(status, {
        "Content-Type": status !== 200 ? "text/plain" : name.endsWith(".js") ? "text/javascript" : "text/html",
        "Cache-Control": "no-store",
      }).end(body);
    });
    await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
    try {
      await use({ url: `http://127.0.0.1:${server.address().port}`, serve: deploy => { dir = deploy.dir; }, requests });
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  },
});

async function expectDeploy(page, id) {
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  // Unlike the HTML integrations, esbuild injects a window global.
  expect(await page.evaluate(() => window.__CHUNK_RELOAD_DEPLOY_ID)).toBe(id);
}

async function clickAndWaitForReload(page) {
  await Promise.all([
    page.waitForEvent("framenavigated", frame => frame === page.mainFrame()),
    page.getByRole("button", { name: "Load" }).click(),
  ]);
  await page.waitForLoadState();
  expect(await page.evaluate(() => performance.getEntriesByType("navigation")[0].type)).toBe("reload");
}

test("a stale esbuild production chunk reloads once into the new deploy", async ({ page, site }, info) => {
  const a = await buildDeploy(info.outputPath("a"), "v1");
  const b = await buildDeploy(info.outputPath("b"), "v2");
  expect(a.lazy).not.toBe(b.lazy);

  site.serve(a);
  await page.goto(site.url);
  await expectDeploy(page, a.id);
  site.serve(b);
  await clickAndWaitForReload(page);
  await expectDeploy(page, b.id);
  await page.getByRole("button", { name: "Load" }).click();
  await expect(page.locator("output")).toHaveText(b.id);

  // As with Vite and Webpack, the storage record is written before reloading:
  // the failing document knows v1, not the future deploy v2.
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("chunk-reload:deploy"))))
    .toEqual({ previous: null, next: a.id });
  expect(site.requests.filter(r => ["/", "/" + a.lazy, "/" + b.lazy].includes(r.path))).toEqual([
    { path: "/", status: 200 }, { path: "/" + a.lazy, status: 404 },
    { path: "/", status: 200 }, { path: "/" + b.lazy, status: 200 },
  ]);
});

test("a persistently missing esbuild chunk cannot reload the same tab twice", async ({ page, site }, info) => {
  const a = await buildDeploy(info.outputPath("incomplete"), "v1");
  await unlink(join(a.dir, a.lazy));
  site.serve(a);
  await page.goto(site.url);
  await expectDeploy(page, a.id);
  await clickAndWaitForReload(page);
  await expectDeploy(page, a.id);

  // A real rejected import reaches the app instead of starting a navigation.
  const outcome = await page.evaluate(() => new Promise(resolve => {
    window.navigation.addEventListener("navigate", () => resolve("navigated"), { once: true });
    window.addEventListener("unhandledrejection", event => resolve(event.reason.name), { once: true });
    document.querySelector("button").click();
  }));
  expect(outcome).toBe("TypeError");
  expect(site.requests.filter(r => ["/", "/" + a.lazy].includes(r.path))).toEqual([
    { path: "/", status: 200 }, { path: "/" + a.lazy, status: 404 },
    { path: "/", status: 200 }, { path: "/" + a.lazy, status: 404 },
  ]);
});
