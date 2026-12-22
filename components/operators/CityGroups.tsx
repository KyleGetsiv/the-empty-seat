// Cities grouped by service status. Spec: plans/lane-2-operator-profiles.md.

import { Tooltip } from "@/components/ui/Tooltip";
import type { CityGroup } from "@/lib/operators";

function formatMonth(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

export function CityGroups({ groups }: { groups: CityGroup[] }) {
  return (
    <section aria-labelledby="cities-heading">
      <h2 id="cities-heading" className="font-serif text-2xl text-foreground">
        Cities
      </h2>
      {groups.length === 0 ? (
        <p className="mt-4 text-sm text-muted">No cities on record for this operator yet.</p>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-8 border-t border-border pt-6 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => (
            <div key={g.status}>
              <h3 className="text-sm text-foreground">
                {g.explain ? (
                  <Tooltip content={g.explain}>
                    <span className="cursor-help border-b border-dotted border-muted">{g.label}</span>
                  </Tooltip>
                ) : (
                  g.label
                )}{" "}
                <span className="text-muted">({g.cities.length})</span>
              </h3>
              <ul className="mt-3 space-y-1.5 text-sm">
                {g.cities.map((c) => (
                  <li key={`${c.name}-${c.country}`} className="flex items-baseline justify-between gap-4">
                    <span className="text-foreground">{c.name}</span>
                    <span className="whitespace-nowrap text-xs text-muted">
                      {c.launch_date
                        ? g.status === "announced" ? formatMonth(c.launch_date) : `since ${formatMonth(c.launch_date)}`
                        : g.status === "announced"
                          ? "announced only, no date"
                          : "date not on record"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
