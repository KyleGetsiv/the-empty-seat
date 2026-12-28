// The homepage is the scoreboard: who is ahead in robotaxis, on real,
// reviewed figures (plans/lane-7-home-scoreboard.md; owner decision
// 2026-12-22). The Waymo-first page that used to be here is at /waymo.

import { PageShell } from "@/components/sections/PageShell";
import { WhoIsAhead } from "@/components/scoreboard/WhoIsAhead";
import { HomeLatest } from "@/components/home/HomeLatest";

export const revalidate = 3600;

export const metadata = {
  title: "Who is ahead | The Empty Seat",
  description:
    "Robotaxi operators compared on fleet size, cities live, autonomous miles and paid rides, each figure with its source, its date and how far to trust it.",
};

export default function Home() {
  return (
    <PageShell>
      <WhoIsAhead />
      <HomeLatest />
    </PageShell>
  );
}
