import { build } from "esbuild";
import { zipSync } from "fflate";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));

/** Bundles the ToolPkg entry and its independent Compose DSL screen. */
async function bundle() {
  const shared = { absWorkingDir: root, bundle: true, format: "cjs", platform: "neutral", target: "es2020", write: false, charset: "utf8" };
  const main = await build({ ...shared, entryPoints: ["src/main.ts"], external: ["./ui/index.ui.js"] });
  const screen = await build({ ...shared, entryPoints: ["src/ui/index.ui.ts"] });
  return {
    "dist/main.js": main.outputFiles[0].contents,
    "dist/ui/index.ui.js": screen.outputFiles[0].contents,
  };
}

/** Includes editable plugin sources in the distributable without copying dependencies. */
async function includeSources(directory, entries) {
  for (const item of await readdir(path.join(root, directory), { withFileTypes: true })) {
    const relative = directory + "/" + item.name;
    if (item.isDirectory()) await includeSources(relative, entries);
    else if (item.isFile()) entries[relative] = new Uint8Array(await readFile(path.join(root, relative)));
  }
}

async function pack() {
  const scripts = await bundle();
  const entries = { ...scripts };
  for (const file of ["manifest.json", "package.json", "tsconfig.json", "README.md", "LICENSE", "THIRD_PARTY_NOTICES.md"]) {
    entries[file] = new Uint8Array(await readFile(path.join(root, file)));
  }
  entries["modules/lp_answer.wasm"] = new Uint8Array(await readFile(path.join(root, "modules/lp_answer.wasm")));
  for (const directory of ["src", "crates", "scripts", "types"]) await includeSources(directory, entries);
  const manifest = JSON.parse(new TextDecoder().decode(entries["manifest.json"]));
  for (const resource of manifest.resources) {
    if (!(resource.path in entries)) throw new Error("Missing declared resource: " + resource.path);
  }
  for (const [relative, content] of Object.entries(scripts)) {
    await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
    await writeFile(path.join(root, relative), content);
  }
  const archive = zipSync(entries, { level: 9, mtime: new Date(1980, 0, 1) });
  await writeFile(path.join(root, "dist/littlepress.toolpkg"), archive);
  console.log("Packed LittlePress ToolPkg: " + archive.length + " bytes");
}

await pack();
