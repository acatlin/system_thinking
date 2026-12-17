/**
 * Wrap something that appears later, so that a screen reader says it when it does. The wrapper
 * is there from the start: a region that is itself hidden until the last moment is often missed.
 */
export function announced(node: HTMLElement): HTMLElement {
  const region = node.ownerDocument.createElement("div");
  region.setAttribute("role", "status");
  region.append(node);
  return region;
}
