import { build } from "esbuild";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, "../..");

async function main() {
  await build({
    entryPoints: [resolve(__dirname, "toolbar.ts")],
    bundle: true,
    format: "iife",
    outfile: resolve(ROOT, "dist/docmost-ai/toolbar.js"),
    minify: true,
    target: "es2020",
    sourcemap: true,
  });
  console.log("Built dist/docmost-ai/toolbar.js");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
