// A "Cite" disclosure: the citation as text, and a button to copy it. A
// details element, so it opens and the text can be selected with JavaScript
// off. Spec: plans/lane-38-data-download.md (part 38b).

import { CopyButton } from "@/components/ui/CopyButton";

export function CiteDisclosure({ citation, label = "Cite" }: { citation: string; label?: string }) {
  return (
    <details className="mt-2 text-xs text-muted">
      <summary className="cursor-pointer select-none underline decoration-border underline-offset-2 hover:text-accent">{label}</summary>
      <p className="mt-2 break-words rounded border border-border bg-surface p-3 text-xs leading-relaxed text-foreground" data-citation>
        {citation}
      </p>
      <div className="mt-2">
        <CopyButton text={citation} label="Copy citation" />
      </div>
    </details>
  );
}
