// lib/methodology.ts
// Which methodology text the page shows. The database text was written when
// the site covered Waymo alone. Until the owner edits it after the rebuild,
// the page shows the draft that describes the multi-operator site.

export const METHODOLOGY_REBUILD_DATE = "2026-12-25T00:00:00Z";

export function ownerHasEdited(row: { markdown_body: string | null; updated_at: string | null } | null, since = METHODOLOGY_REBUILD_DATE): boolean {
  if (!row || !row.markdown_body || row.markdown_body.trim() === "" || !row.updated_at) return false;
  const edited = Date.parse(row.updated_at);
  return Number.isFinite(edited) && edited > Date.parse(since);
}

// The same rule for any site_content text written before the rebuild
// (lane 22): the owner's text once edited since, the code's draft until then.
export function ownerTextOrDraft(row: { markdown_body: string | null; updated_at: string | null } | null, draft: string): string {
  return ownerHasEdited(row) ? row!.markdown_body! : draft;
}

// What the admin editor puts in its box: the draft the site is showing while
// the row has not been edited since the rebuild, the row's own text after.
export function editorText(row: { markdown_body: string | null; updated_at: string | null }, draft: string | null): { text: string; isDraft: boolean } {
  if (draft !== null && !ownerHasEdited(row)) return { text: draft, isDraft: true };
  return { text: row.markdown_body ?? "", isDraft: false };
}
