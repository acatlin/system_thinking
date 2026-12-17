/**
 * Entry point for every page. Bundled by esbuild into a single classic script
 * (assets/js/course.js) so that pages also work when opened straight from disk.
 */
import { mountAllHandoffChecks } from "./handoff-ui.ts";
import type { KeyValueStore } from "./quiz-core.ts";
import { mountAllQuizzes } from "./quiz-ui.ts";
import { mountAllShops } from "./shop-ui.ts";
import { mountAllSorters } from "./sorter.ts";
import { markCompletedLessons, mountCopyButtons, mountReveals } from "./widgets.ts";

function browserStore(): KeyValueStore | undefined {
  try {
    const store = window.localStorage;
    const probe = "st4a:probe";
    store.setItem(probe, "1");
    store.removeItem(probe);
    return store;
  } catch {
    return undefined;
  }
}

function start(): void {
  const store = browserStore();
  mountAllQuizzes(document, store === undefined ? {} : { store });
  mountReveals(document, store);
  mountAllSorters(document);
  mountAllShops(document);
  mountAllHandoffChecks(document);
  // The clipboard API exists only in secure contexts. Reject instead of throwing,
  // so that the button can tell the reader to select the text and copy it by hand.
  mountCopyButtons(document, (text) => {
    const clipboard: Clipboard | undefined = navigator.clipboard;
    return clipboard === undefined
      ? Promise.reject(new Error("The clipboard is not available on this page."))
      : clipboard.writeText(text);
  });
  if (store !== undefined) {
    markCompletedLessons(document, store);
  }
  document.documentElement.dataset["enhanced"] = "true";
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", start);
} else {
  start();
}
