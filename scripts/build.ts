/**
 * Build the site.
 *
 *   1. Bundle the TypeScript widgets into one classic script, assets/js/course.js,
 *      so that pages work on GitHub Pages and when opened straight from disk.
 *   2. Assemble the public site in _site/ (only student-facing files).
 *   3. Zip starter-kit/ into a download.
 */
import { build } from "esbuild";
import { zipSync, type Zippable } from "fflate";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import {
  PUBLIC_DIRS,
  ROOT,
  SITE_DIR,
  STARTER_KIT_DIR,
  STARTER_KIT_FOLDER_IN_ZIP,
  STARTER_KIT_ZIP,
  posixRelative,
  rootPages,
  walk,
} from "./site-files.ts";

async function bundleScripts(): Promise<void> {
  await build({
    entryPoints: [join(ROOT, "src", "main.ts")],
    outfile: join(ROOT, "assets", "js", "course.js"),
    bundle: true,
    format: "iife",
    // Old tablets count too. A pattern that Safari 15 cannot read would stop the whole script there.
    target: ["es2020", "safari15"],
    logOverride: { "unsupported-regexp": "error" },
    minify: false,
    legalComments: "none",
    banner: { js: "/* Built from src/*.ts by scripts/build.ts. Do not edit by hand. */" },
    logLevel: "warning",
  });
}

function assembleSite(): number {
  rmSync(SITE_DIR, { recursive: true, force: true });
  mkdirSync(SITE_DIR, { recursive: true });

  let copied = 0;
  for (const page of rootPages()) {
    cpSync(page, join(SITE_DIR, basename(page)));
    copied += 1;
  }
  for (const dir of PUBLIC_DIRS) {
    const source = join(ROOT, dir);
    if (existsSync(source)) {
      cpSync(source, join(SITE_DIR, dir), { recursive: true });
      copied += walk(source).length;
    }
  }
  // GitHub Pages: serve the files as they are, without running Jekyll.
  writeFileSync(join(SITE_DIR, ".nojekyll"), "");
  return copied;
}

function zipStarterKit(): number {
  if (!existsSync(STARTER_KIT_DIR)) {
    return 0;
  }
  const entries: Zippable = {};
  // Leave out what running the kit's own scripts produces, so that a local build
  // and a clean checkout make the same archive.
  const generated = /(^|\/)(out|__pycache__)\/|\.pyc$|(^|\/)questions-asked\.md$/u;
  const files = walk(STARTER_KIT_DIR).filter((file) => !generated.test(posixRelative(STARTER_KIT_DIR, file)));
  for (const file of files) {
    const inZip = `${STARTER_KIT_FOLDER_IN_ZIP}/${posixRelative(STARTER_KIT_DIR, file)}`;
    entries[inZip] = new Uint8Array(readFileSync(file));
  }
  const target = join(SITE_DIR, STARTER_KIT_ZIP);
  mkdirSync(dirname(target), { recursive: true });
  // A fixed timestamp keeps the archive identical between builds of the same content.
  writeFileSync(target, zipSync(entries, { level: 9, mtime: new Date("2026-01-01T00:00:00Z") }));
  return files.length;
}

await bundleScripts();
const copied = assembleSite();
const zipped = zipStarterKit();
console.log(`Built assets/js/course.js; copied ${copied} files to _site/; zipped ${zipped} starter-kit files.`);
