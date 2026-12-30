import { createSupabaseServerClient } from "@/lib/supabase/server";
import { quarterTrips } from "@/lib/cpuc-trips";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { CityLaunchTimeline } from "@/components/operations/CityLaunchTimeline";
import {
  QuarterlyTripsChart,
  type ChartDataPoint,
} from "@/components/operations/QuarterlyTripsChart";
import { CoverageMapClient } from "@/components/operations/CoverageMapClient";
import { QuarterlyTripsTable } from "@/components/operations/QuarterlyTripsTable";
import { MapCityList } from "@/components/ui/MapCityList";
import type { TimelineCity } from "@/components/operations/CityLaunchTimeline";
import type { MapCity } from "@/components/operations/CoverageMapClient";
import { announcedSentence, isAnnounced, outsideOpeningView, waymoMapCities } from "@/lib/waymo-map";

async function getWaymoCities() {
  const supabase = await createSupabaseServerClient();

  const { data: company } = await supabase
    .from("companies")
    .select("id, display_name")
    .eq("slug", "waymo")
    .single();

  if (!company) return { cities: [], waymoId: null, name: "" };

  const { data: cities } = await supabase
    .from("cities")
    .select(
      "id, name, metro_area, launch_date, public_access_date, service_area_sq_mi, status, latitude, longitude, status_source_id, status_as_of, status_source_tier"
    )
    .eq("company_id", (company as { id: string }).id)
    // Announced cities have no launch date and sort last. The timeline
    // below still takes only launched cities; the map takes both.
    .order("launch_date", { ascending: true, nullsFirst: false });

  const found = company as { id: string; display_name: string };
  return { cities: cities ?? [], waymoId: found.id, name: found.display_name };
}

async function getCpucChartData(waymoId: string): Promise<ChartDataPoint[]> {
  const supabase = await createSupabaseServerClient();

  const { data } = await supabase
    .from("ride_estimates")
    .select("period_start, rides_per_week, trips_total")
    .eq("company_id", waymoId)
    .is("city_id", null)
    .order("period_start", { ascending: true });

  if (!data || data.length === 0) return [];

  const rows = data as { period_start: string; rides_per_week: number; trips_total: number | null }[];

  return rows.map((row, i) => {
    const d = new Date(row.period_start + "T00:00:00Z");
    const year = d.getUTCFullYear();
    const q = Math.floor(d.getUTCMonth() / 3) + 1;
    const trips = quarterTrips(row);
    const prevTrips = i > 0 ? quarterTrips(rows[i - 1]) : null;
    const qoqGrowth =
      prevTrips && prevTrips > 0 ? ((trips - prevTrips) / prevTrips) * 100 : null;
    return { label: `Q${q} ${year}`, trips, qoqGrowth };
  });
}

export async function Operations() {
  const { cities, waymoId, name } = await getWaymoCities();

  const cpucChartData: ChartDataPoint[] = waymoId
    ? await getCpucChartData(waymoId)
    : [];

  const timelineCities: TimelineCity[] = cities
    .filter((c) => c.launch_date !== null)
    .map((c) => ({
      id: c.id,
      name: c.name,
      metro_area: c.metro_area,
      launch_date: c.launch_date as string,
      public_access_date: c.public_access_date,
      service_area_sq_mi: c.service_area_sq_mi ? Number(c.service_area_sq_mi) : null,
      status: c.status,
      latitude: c.latitude ? Number(c.latitude) : null,
      longitude: c.longitude ? Number(c.longitude) : null,
    }));

  const mapCities: MapCity[] = waymoMapCities(cities);
  const announced = mapCities.filter(isAnnounced);
  const outOfView = announced.filter(outsideOpeningView).map((c) => c.name);

  return (
    <section
      id="operations"
      className="border-b border-border scroll-mt-20"
    >
      <Container className="py-24 sm:py-32">
        <Heading level={2}>Operations</Heading>

        {/* TODO: user to replace with section intro copy */}
        <p className="mt-3 text-muted text-base max-w-2xl">
          Where Waymo operates, when each market opened, and its California trip volume by
          quarter, from California Public Utilities Commission filings.
        </p>

        {/* The map comes first, above the list of cities by launch date
            (owner's ask, 2026-12-28). */}
        {/* No paragraph introduces the map (the owner, 2026-12-29: explanations
            of what is right above or below go; a small footnote may stay). */}
        <div className="mt-10" />
        <CoverageMapClient name={name} cities={mapCities} />
        <MapCityList cities={mapCities.map((c) => ({ name: c.name, status: c.status }))} />
        {announced.length > 0 && <p className="mt-3 max-w-2xl text-xs leading-relaxed text-muted">{announcedSentence(announced.length, outOfView)}</p>}

        <div className="mt-6">
          <CityLaunchTimeline cities={timelineCities} />
        </div>

        {/* TODO: user to replace with timeline-to-chart transition copy */}
        <p className="mt-16 mb-10 text-muted text-base max-w-2xl">
          The chart below tracks California trip volume by quarter from CPUC filings, the most
          detailed public record of Waymo&apos;s rides.
        </p>

        <QuarterlyTripsChart data={cpucChartData} />
        <QuarterlyTripsTable data={cpucChartData} />

        <p className="mt-16 text-xs text-muted max-w-2xl leading-relaxed">
          Quarterly figures are from California Public Utilities Commission filings.
          See the{" "}
          <a
            href="/methodology"
            className="underline hover:text-foreground transition-colors"
          >
            methodology page
          </a>
          {" "}for full source attribution, data limitations, and a pointer to live
          community-tracked data.
        </p>
      </Container>
    </section>
  );
}
