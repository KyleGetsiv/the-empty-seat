"use client";

// A statement reads oldest on the left, so on a phone its latest period
// starts off screen. This opens the wide table inside it at its right edge.
// The table is in the page either way; without JavaScript it opens at the
// left and scrolls as before. (The revenue build does the same for itself.)

import { useEffect, useRef, type ReactNode } from "react";

export function OpenAtEnd({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const region = box.current?.querySelector<HTMLElement>('[role="region"]');
    if (!region) return;
    // After the first paint, when the table has its final width.
    const frame = requestAnimationFrame(() => {
      region.scrollLeft = region.scrollWidth;
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <div ref={box}>{children}</div>;
}
