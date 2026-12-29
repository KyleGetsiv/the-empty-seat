// The row of links under a deep dive's opening that jump to its sections
// (lane 65; the owner's ask of 2026-12-29: "headers that link to the below
// sections in the deep dives"). Server-rendered, plain anchors, no script.
// Each link is the name of a section on the same page.

export interface SectionLink {
  // The id of the section, or of its heading, on this page.
  id: string;
  label: string;
}

export function SectionNav({ label, links }: { label: string; links: readonly SectionLink[] }) {
  if (links.length === 0) return null;
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2">
        {links.map((l) => (
          <li key={l.id}>
            <a
              href={`#${l.id}`}
              className="inline-block rounded-full border border-border bg-background px-4 py-2 text-sm text-foreground transition-colors hover:border-accent hover:text-accent"
            >
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
