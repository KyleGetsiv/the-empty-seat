// lib/links.ts
// Which links leave the site. Pure.
//
// A link that leaves opens in a new browser tab, so a reader who follows a
// figure to its source still has this site open behind it (owner's request,
// 2026-12-28). A link to another page of this site stays in the same tab.

export function isOutsideLink(href: string | null | undefined): boolean {
  return typeof href === "string" && /^https?:\/\//i.test(href.trim());
}

// The two attributes every outside link carries. "noopener" keeps the page
// that opens from reaching back into this one.
export const OUTSIDE_LINK = { target: "_blank", rel: "noopener noreferrer" } as const;
