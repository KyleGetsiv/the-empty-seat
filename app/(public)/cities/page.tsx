// The city index. Spec: plans/lane-9-city-pages.md.

import { CityIndexView } from "@/components/cities/CityViews";
import { getCityPages, splitTopCities } from "@/lib/city-pages";

export const revalidate = 3600;

export const metadata = {
  title: "Cities | The Empty Seat",
  // TODO: user to replace with final copy
  description: "Where robotaxi operators run, city by city: who carries public riders, who is testing, and the source for each.",
};

export default async function CitiesPage() {
  const { top, rest } = splitTopCities(await getCityPages());
  return <CityIndexView top={top} rest={rest} />;
}
