// lib/cpuc-trips.ts
// A quarter's trips from a CPUC row. Pure and client-safe.
//
// The series was stored as a weekly rate: trips over thirteen, rounded down.
// Every page then multiplied it back by thirteen, which loses up to twelve
// trips a quarter (Zoox, Q2 2026: 35,684 filed, 35,672 shown). Since
// migration 0025 the row also holds the count as filed. Use it when it is
// there; the old arithmetic remains only for a row not yet read again.
//
// Found on the live Zoox page on 2026-12-28, where the new mileage table
// showed 35,684 and the trips table above it 35,672 for the same quarter.

export const WEEKS_PER_QUARTER = 13;

export function quarterTrips(row: { trips_total?: number | string | null; rides_per_week?: number | null }): number {
  const filed = row.trips_total === null || row.trips_total === undefined || row.trips_total === "" ? null : Number(row.trips_total);
  if (filed !== null && Number.isFinite(filed) && filed >= 0) return filed;
  return (row.rides_per_week ?? 0) * WEEKS_PER_QUARTER;
}
