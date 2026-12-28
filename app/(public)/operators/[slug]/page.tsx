// One page per ranked operator. Spec: plans/lane-2-operator-profiles.md.
// Same sections for every operator; where one discloses little, the gaps
// are the content. Reached from the operator names on the homepage scoreboard.

import { siteOrigin } from "@/lib/site";
import { notFound } from "next/navigation";
import { OperatorProfileView } from "@/components/operators/OperatorProfileView";
import { getOperatorProfile } from "@/lib/operators";
import { RANKED_PROGRAMS } from "@/lib/scoreboard-data";

export const revalidate = 3600;
// Anything outside the six ranked programs is a 404, never a render attempt.
export const dynamicParams = false;

export function generateStaticParams() {
  return RANKED_PROGRAMS.map((slug) => ({ slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const profile = await getOperatorProfile(slug);
  if (!profile) return {};
  return {
    title: `${profile.name} | The Empty Seat`,
    description: `Where ${profile.name} runs, what it has disclosed, how far to trust each figure, and what has been said about it on earnings calls.`,
  };
}

export default async function OperatorProfilePage({ params }: Props) {
  const { slug } = await params;
  const profile = await getOperatorProfile(slug);
  if (!profile) notFound();

  // The day this page was rendered; ISR re-renders hourly.
  const today = new Date().toISOString().slice(0, 10);
  return <OperatorProfileView profile={profile} today={today} origin={siteOrigin()} />;
}
