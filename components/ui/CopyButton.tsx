"use client";

// Copies a fixed string to the clipboard and says so. The text to copy is
// rendered by the server beside this button, so it is readable and
// selectable with JavaScript off; the button is only a convenience.

import { useState } from "react";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("copied");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 2500);
      }}
      className="rounded border border-border px-3 py-1.5 text-sm text-foreground hover:border-accent hover:text-accent transition-colors"
    >
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Select the text to copy" : label}</span>
    </button>
  );
}
