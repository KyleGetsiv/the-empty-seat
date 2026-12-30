// The vehicles section of a deep dive (lane 66c). The owner, 2026-12-29: "I
// want to have a section on the vehicles. So for Waymo, we're going to need
// to have something on all of the vehicles they have, and the same for
// Tesla and the same for Zoox."
//
// A card per vehicle: the owner's drawing, the vehicle's words and each
// number with a link to its source. Every word and number is server-rendered
// text. Nothing is drawn when no vehicle is on file.
//
// The owner's second pass, 2026-12-29: the sketch floats on the page with no
// box, border or caption; a source is the one word "source"; an approximate
// number takes "~"; the driving system, top speed and battery are left off;
// a third party's cost is "Estimated cost". What the word "source" no longer
// says (publisher, date, tier, who made an estimate) is the link's hover
// text and its name for a screen reader.

import Image from "next/image";
import type { VehicleView } from "@/lib/vehicles";
import { CARD_FACTS, cardLabel, sourceDetail, vehiclesLine } from "@/lib/vehicles";
import { Term } from "@/components/ui/Term";
import type { GlossaryKey } from "@/lib/glossary";
import { PAGE_COPY } from "@/lib/page-copy";

function Source({ url, detail }: { url: string; detail: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" title={detail} aria-label={`Source: ${detail}`} className="whitespace-nowrap text-xs text-muted underline decoration-border underline-offset-2 hover:text-accent hover:decoration-accent">
      source
    </a>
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
  const facts = CARD_FACTS.flatMap((key) => vehicle.facts.filter((f) => f.fact === key));
  return (
    <li className="flex flex-col">
      {vehicle.imagePath && (
        <div className="relative aspect-[3/2]">
          <Image src={vehicle.imagePath} alt={`${copy.illustration}: ${vehicle.name}`} fill unoptimized sizes="(min-width: 640px) 50vw, 100vw" className="object-contain" />
        </div>
      )}
      <h3 className="mt-4 font-serif text-xl text-foreground">{vehicle.name}</h3>
      <p className="mt-1 text-sm text-muted">
        {vehicle.status === "in_service" ? copy.inService : copy.announced} <Source url={vehicle.source.url} detail={vehicle.source.detail} />
      </p>
      {vehicle.summary && <p className="mt-3 text-sm leading-relaxed text-foreground">{vehicle.summary}</p>}
      <dl className="mt-4 border-b border-border">
        {vehicle.maker && <Row label={copy.maker}>{vehicle.maker}</Row>}
        {vehicle.baseVehicle && <Row label={copy.baseVehicle}>{vehicle.baseVehicle}</Row>}
        {facts.map((f) => (
          <Row key={f.fact} label={cardLabel(f)} term={f.term}>
            <span className="tabular-nums">{f.text}</span> <Source url={f.source.url} detail={sourceDetail(f)} />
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
      <p className="mt-3 max-w-2xl text-base leading-relaxed text-foreground">{vehiclesLine(vehicles)}</p>
      <ul className="mt-8 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {vehicles.map((v) => (
          <VehicleCard key={v.id} vehicle={v} />
        ))}
      </ul>
    </section>
  );
}
