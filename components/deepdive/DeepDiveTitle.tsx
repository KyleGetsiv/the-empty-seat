// The top of a deep dive: the way back, the name, one optional line under it
// and the vehicle drawing (lane 73a). The owner, 2026-12-30: the Waymo page
// had no "Waymo" in its title; the line under a name says only whose
// subsidiary the operator is, and nothing where there is nothing to say.

import Link from "next/link";
import { Heading } from "@/components/ui/Heading";
import { HeaderSketch } from "@/components/deepdive/HeaderSketch";
import type { VehicleView } from "@/lib/vehicles";

export function DeepDiveTitle({ name, under, vehicle }: { name: string; under: string | null; vehicle: VehicleView | null }) {
  return (
    <>
      <p className="text-sm text-muted">
        <Link href="/deep-dives" className="underline underline-offset-2 hover:text-accent">
          Deep dives
        </Link>
      </p>
      <div className="mt-3 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between sm:gap-10">
        <div>
          <Heading level={1}>{name}</Heading>
          {under && <p className="mt-3 text-sm text-muted">{under}</p>}
        </div>
        <HeaderSketch vehicle={vehicle} />
      </div>
    </>
  );
}
