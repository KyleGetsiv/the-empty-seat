// The scoreboard is the homepage (plans/lane-7-home-scoreboard.md). This
// address was its home while its figures were being refreshed; it now sends
// readers to "/". A temporary redirect on purpose: a permanent one is
// cached by browsers and cannot be taken back.

import { redirect } from "next/navigation";

export default function ScoreboardRedirect() {
  redirect("/");
}
