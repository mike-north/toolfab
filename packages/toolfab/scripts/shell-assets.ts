/** Package the shell parser beside each standalone runtime without changing its syntax bridge. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { BuildOptions, Plugin } from "esbuild";

/** Distribution artifacts have no runtime package resolver, so the binary is a local asset. */
const shellAsset: Plugin = {
  name: "sh-ast-asset",
  setup(build) {
    build.onLoad({ filter: /[/\\]sh-ast[/\\]dist[/\\]wasm-instance\.js$/ }, ({ path }) => {
      const source = readFileSync(path, "utf8");
      const packageLayout = "const wasmPath = path.join(here, '..', 'shim', 'sh-ast.wasm');";
      if (!source.includes(packageLayout)) {
        throw new Error("The sh-ast WASM loader changed. Update the standalone asset binding.");
      }
      return {
        contents: source.replace(packageLayout,
          'import wasmAsset from "../shim/sh-ast.wasm";\nconst wasmPath = new URL(wasmAsset, import.meta.url);'),
        resolveDir: dirname(path),
        loader: "js",
      };
    });
  },
};

/** Keep the parser binary byte-identical to the locked dependency. @internal */
export const shellAssetOptions: BuildOptions = {
  assetNames: "[name]",
  loader: { ".wasm": "file" },
  plugins: [shellAsset],
};

/** Redistributed parser code and its compiled dependencies travel with their licenses. @internal */
export function writeShellNotices(outDir: string): void {
  const astRoot = join(dirname(fileURLToPath(import.meta.resolve("sh-ast"))), "..");
  const analysisRoot = join(dirname(fileURLToPath(import.meta.resolve("sh-analysis"))), "..");
  const pathnameRoot = dirname(fileURLToPath(import.meta.resolve("picomatch")));
  const notices = [
    "# Shell parser licenses and notices",
    "## sh-analysis\n\n" + readFileSync(join(analysisRoot, "LICENSE"), "utf8").trimEnd(),
    "## sh-ast\n\n" + readFileSync(join(astRoot, "LICENSE"), "utf8").trimEnd(),
    readFileSync(join(astRoot, "THIRD_PARTY_NOTICES.md"), "utf8").trimEnd(),
    "## picomatch\n\n" + readFileSync(join(pathnameRoot, "LICENSE"), "utf8").trimEnd(),
  ];
  writeFileSync(join(outDir, "sh-ast-NOTICES.md"), notices.join("\n\n") + "\n");
}
