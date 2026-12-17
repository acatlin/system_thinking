/**
 * Shared knowledge about which files make up the public site, used by the
 * build, the content checks and the link checkers.
 */
import { readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const SITE_DIR = join(ROOT, "_site");

/** Folders that are published as they are. */
export const PUBLIC_DIRS = ["assets"] as const;

/** Folder whose contents are zipped into a download for students. */
export const STARTER_KIT_DIR = join(ROOT, "starter-kit");
export const STARTER_KIT_ZIP = "downloads/system-thinking-kit.zip";
export const STARTER_KIT_FOLDER_IN_ZIP = "system-thinking-kit";

/** Every file under `dir`, as absolute paths, in a stable order. */
export function walk(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      found.push(...walk(full));
    } else {
      found.push(full);
    }
  }
  return found;
}

/** A path relative to `from`, always with forward slashes. */
export function posixRelative(from: string, to: string): string {
  return relative(from, to).split(sep).join("/");
}

/** Every page of the site. They all sit at the top level, so a link never has to climb. */
export function rootPages(): string[] {
  return readdirSync(ROOT)
    .filter((name) => name.endsWith(".html"))
    .sort()
    .map((name) => join(ROOT, name));
}
