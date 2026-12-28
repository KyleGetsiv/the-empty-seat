// The city index. Spec: plans/lane-9-city-pages.md.

import { CityIndexView } from "@/components/cities/CityViews";
import { PAGE_COPY } from "@/lib/page-copy";
import { getCityPages, splitTopCities } from "@/lib/city-pages";

export const revalidate = 3600;

export const metadata = {
  title: "Cities | The Empty Seat",
  // TODO: user to replace with final copy
  description: PAGE_COPY.cities.description,
};

export default async function CitiesPage() {
  const { top, rest } = splitTopCities(await getCityPages());
  return <CityIndexView top={top} rest={rest} />;
}
