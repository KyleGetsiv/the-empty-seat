// lib/map-unavailable.ts
// A browser with WebGL off cannot draw a map, and mapbox-gl throws when
// asked to. Left uncaught inside an effect, that replaced the whole page
// with the framework's error screen (found on /waymo, 2026-12-26). The map
// components call this instead: the box says why it is empty and the rest
// of the page, with the same cities in text, stays up.

export const MAP_UNAVAILABLE_TEXT =
  "The map cannot be drawn in this browser, which has WebGL turned off or does not support it. The same cities are listed on this page.";

export function startMap<T>(container: HTMLElement, make: () => T): T | null {
  try {
    return make();
  } catch (err) {
    console.warn("[map] could not start", err);
    container.textContent = MAP_UNAVAILABLE_TEXT;
    container.setAttribute("role", "note");
    container.style.height = "auto";
    container.style.minHeight = "0";
    container.style.padding = "2.5rem 1.5rem";
    container.style.fontSize = "0.875rem";
    container.style.color = "var(--color-muted, #6B6B6B)";
    return null;
  }
}
