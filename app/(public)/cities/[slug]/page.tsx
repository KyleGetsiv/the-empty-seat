// One page per top city. Spec: plans/lane-9-city-pages.md.
// Which cities have a page is derived from the data on each render, so the
// set follows the record; a slug outside it is a 404.

import { notFound } from "next/navigation";
import { CityPageView } from "@/components/cities/CityViews";
import { citySummary, getCityPages, splitTopCities } from "@/lib/city-pages";

export const revalidate = 3600;

type Props = { params: Promise<{ slug: string }> };

async function find(slug: string) {
  return splitTopCities(await getCityPages()).top.find((c) => c.slug === slug) ?? null;
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const page = await find(slug);
  if (!page) return {};
  return { title: `${page.name} | The Empty Seat`, description: citySummary(page) };
}

export default async function CityPage({ params }: Props) {
  const { slug } = await params;
  const page = await find(slug);
  if (!page) notFound();
  return <CityPageView page={page} />;
}
