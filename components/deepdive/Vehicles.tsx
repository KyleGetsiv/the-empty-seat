// The vehicles section of a deep dive (lane 66c). The owner, 2026-12-29: "I
// want to have a section on the vehicles. So for Waymo, we're going to need
// to have something on all of the vehicles they have, and the same for
// Tesla and the same for Zoox."
//
// A card per vehicle: the owner's drawing, marked as an illustration with no
// credit line (his call), the vehicle's words with their source, and each
// number with its own source. Every word and number is server-rendered text.
// Nothing is drawn when no vehicle is on file.

import Image from "next/image";
import type { VehicleView, SourceLink } from "@/lib/vehicles";
import { DRIVING_SYSTEM_TERM, vehiclesLine } from "@/lib/vehicles";
import { Term } from "@/components/ui/Term";
import type { GlossaryKey } from "@/lib/glossary";
import { PAGE_COPY } from "@/lib/page-copy";

function Source({ source }: { source: SourceLink }) {
  return (
    <span className="whitespace-nowrap text-xs text-muted">
      <a href={source.url} target="_blank" rel="noopener noreferrer" className="underline decoration-border underline-offset-2 hover:text-accent hover:decoration-accent">
        {source.label}
      </a>
      {source.tierWord ? `, ${source.tierWord}` : ""}
    </span>
  );
}

// A label a general reader may not know is a glossary term with a tooltip.
// The label itself is still plain text in the page.
function Row({ label, term = null, children }: { label: string; term?: GlossaryKey | null; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-border py-2">
      <dt className="shrink-0 text-sm text-muted">{term ? <Term term={term}>{label}</Term> : label}</dt>
      <dd className="text-right text-sm text-foreground">{children}</dd>
    </div>
  );
}

function VehicleCard({ vehicle }: { vehicle: VehicleView }) {
  const copy = PAGE_COPY.vehicles;
  return (
    <li className="flex flex-col">
      {vehicle.imagePath && (
        <figure>
          <div className="relative aspect-[3/2] overflow-hidden rounded border border-border bg-white">
            <Image src={vehicle.imagePath} alt={`${copy.illustration}: ${vehicle.name}`} fill unoptimized sizes="(min-width: 640px) 50vw, 100vw" className="object-contain p-3" />
          </div>
          <figcaption className="mt-1.5 text-xs text-muted">{copy.illustration}</figcaption>
        </figure>
      )}
      <h3 className="mt-4 font-serif text-xl text-foreground">{vehicle.name}</h3>
      <p className="mt-1 text-sm text-muted">
        {vehicle.status === "in_service" ? copy.inService : copy.announced}. <Source source={vehicle.source} />
      </p>
      {vehicle.summary && <p className="mt-3 text-sm leading-relaxed text-foreground">{vehicle.summary}</p>}
      <dl className="mt-4 border-b border-border">
        {vehicle.maker && <Row label={copy.maker}>{vehicle.maker}</Row>}
        {vehicle.baseVehicle && <Row label={copy.baseVehicle}>{vehicle.baseVehicle}</Row>}
        {vehicle.driverSystem && <Row label={copy.driverSystem} term={DRIVING_SYSTEM_TERM}>{vehicle.driverSystem}</Row>}
        {vehicle.facts.map((f) => (
          <Row key={f.fact} label={f.label} term={f.term}>
            <span className="tabular-nums">{f.text}</span>
            {f.estimateBy ? <span className="text-muted">, {f.estimateBy}</span> : null} <Source source={f.source} />
          </Row>
        ))}
      </dl>
    </li>
  );
}

// The heading, the counted first sentence and the cards. `variant` picks the
// heading style of the page it sits on: the Waymo page's large section
// headings, or the operator deep dive's smaller ones.
export function Vehicles({ vehicles, variant }: { vehicles: readonly VehicleView[]; variant: "waymo" | "operator" }) {
  if (vehicles.length === 0) return null;
  const copy = PAGE_COPY.vehicles;
  return (
    <section aria-labelledby="vehicles-heading">
      <h2 id="vehicles-heading" className={variant === "waymo" ? "scroll-mt-24 font-serif text-3xl text-foreground sm:text-4xl" : "scroll-mt-24 font-serif text-2xl text-foreground"}>
        {copy.heading}
      </h2>
      <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted">
        <span className="text-foreground">{vehiclesLine(vehicles)}</span> {copy.lead}
      </p>
      <ul className="mt-8 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {vehicles.map((v) => (
          <VehicleCard key={v.id} vehicle={v} />
        ))}
      </ul>
    </section>
  );
}
