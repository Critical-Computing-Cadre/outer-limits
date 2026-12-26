import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { manifestFor } from "./manifest.ts";

// `node build.ts` writes dist/chrome. `node build.ts --for-tests` writes dist/chrome-for-tests.
const forTests = process.argv.includes("--for-tests");
const here = (path: string) => new URL(path, import.meta.url).pathname;
const out = here(forTests ? "dist/chrome-for-tests" : "dist/chrome");

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({
  entryPoints: ["background", "barriers", "content", "page-world"].map((name) =>
    here(`src/${name}.ts`),
  ),
  outdir: out,
  bundle: true,
  format: "iife",
  target: "chrome120",
});
await build({
  entryPoints: [here("src/popup.ts")],
  outdir: out,
  bundle: true,
  format: "esm",
  target: "chrome120",
});
await copyFile(here("src/popup.html"), `${out}/popup.html`);
await writeFile(`${out}/manifest.json`, `${JSON.stringify(manifestFor({ forTests }), null, 2)}\n`);
console.log(`Built ${out}`);
