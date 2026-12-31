// The drawing beside a deep dive's title (lane 71b). It floats on the page
// like the drawings on the vehicle cards: no box, no caption.

import Image from "next/image";
import { PAGE_COPY } from "@/lib/page-copy";
import type { VehicleView } from "@/lib/vehicles";

export function HeaderSketch({ vehicle, className = "" }: { vehicle: VehicleView | null; className?: string }) {
  if (!vehicle?.imagePath) return null;
  return (
    <div className={`relative aspect-[3/2] w-full max-w-[18rem] shrink-0 sm:max-w-none sm:w-72 lg:w-96 ${className}`}>
      <Image src={vehicle.imagePath} alt={`${PAGE_COPY.vehicles.illustration}: ${vehicle.name}`} fill unoptimized priority sizes="(min-width: 1024px) 24rem, 18rem" className="object-contain" />
    </div>
  );
}
