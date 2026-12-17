/**
 * When a reader comes back to a page, some browsers put the form fields back as they were,
 * after our scripts have run and without any event. Whatever depends on those fields has to
 * catch up, or the page shows one choice and describes another. Coming back is always over
 * by the time of `pageshow`.
 */
export function afterFieldsAreRestored(doc: Document, catchUp: () => void): void {
  doc.defaultView?.addEventListener("pageshow", catchUp);
}
