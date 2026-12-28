// lib/revalidate-figures.ts
// The public pages that show an operator's figures or facts. Every admin
// action that changes one of the tables those pages read calls this, so a
// correction or a withdrawal is public at once instead of at the next
// hourly rebuild (Codex review, pull request 23). Server-only.
//
// revalidatePath on a literal path does not cascade to a dynamic child, so
// the profile route is named as a pattern.

import { revalidatePath } from "next/cache";

export function revalidateOperatorPages(): void {
  // The scoreboard is the homepage; the Waymo deep dive reads the same tables.
  revalidatePath("/");
  revalidatePath("/waymo");
  // The Tesla and Zoox deep dives read the same figures, cities and milestones.
  revalidatePath("/tesla");
  revalidatePath("/zoox");
  revalidatePath("/operators/[slug]", "page");
  // The fleet comparison reads the same figures as the scoreboard.
  revalidatePath("/fleet");
  // City pages read the cities table the admin edits.
  revalidatePath("/cities");
  revalidatePath("/cities/[slug]", "page");
  // The data files are the scoreboard in another form (lane 38). Without
  // these a corrected figure would stay in the files for up to an hour
  // after it left the page.
  revalidatePath("/data");
  revalidatePath("/data/scoreboard.csv");
  revalidatePath("/data/scoreboard.json");
  // And the page that lists the change itself (lane 40).
  revalidatePath("/changelog");
  // And its feed, which is the same rows in another form (lane 40c).
  revalidatePath("/changelog/feed.xml");
}
