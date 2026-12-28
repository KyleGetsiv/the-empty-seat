// The numbers behind a chart, as a table, under a disclosure. A chart that
// draws in the browser leaves no figure in the page's HTML; this puts every
// plotted value there as text, for a reader without JavaScript, a screen
// reader and a language model. A details element, so the page looks the
// same until it is opened. Spec: plans/lane-39-machine-readable.md (39b).

import type { ReactNode } from "react";

export function FiguresDisclosure({ summary = "Show the figures", children }: { summary?: string; children: ReactNode }) {
  return (
    <details className="mt-6 max-w-3xl text-sm">
      <summary className="cursor-pointer select-none text-muted underline decoration-border underline-offset-2 hover:text-accent">{summary}</summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}

export const figuresTableClass = "w-full min-w-[20rem] border-collapse text-left text-sm";
export const figuresHeadClass = "border-b border-border text-xs uppercase tracking-wide text-muted";
