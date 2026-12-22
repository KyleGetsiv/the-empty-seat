import { Tooltip } from "@/components/ui/Tooltip";
import {
  MEASURES,
  type Measure,
  type ScoreboardCell,
  type ScoreboardColumn,
  type SourceTier,
} from "@/lib/scoreboard";

const measures: Record<Measure, { label: string; description: string }> = {
  fleet_size: { label: "Fleet size", description: "Vehicles in the operator’s fleet." },
  cities_live: { label: "Cities live", description: "Cities where riders can use the service." },
  driverless_miles: {
    label: "Driverless miles",
    description: "Miles driven without a safety driver on board.",
  },
  paid_rides: { label: "Paid rides", description: "Trips for which a rider paid a fare." },
};

const tiers: Record<SourceTier, { label: string; description: string }> = {
  company_disclosed: {
    label: "Company",
    description: "The operator reported this figure directly.",
  },
  regulatory: {
    label: "Regulatory",
    description: "This figure comes from a regulatory filing.",
  },
  press_reported: {
    label: "Press",
    description: "A news outlet reported this figure. It can lead a row but does not count toward disclosures.",
  },
  community_tracked: {
    label: "Community-tracked",
    description: "An estimate from independent observers. It cannot lead a row or count toward disclosures.",
  },
};

const numbers = new Intl.NumberFormat("en-US");
const dates = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function Reading({ cell, leads }: { cell: ScoreboardCell; leads: boolean }) {
  if (cell.value === null) {
    return <span className="text-sm text-muted">Not disclosed</span>;
  }

  const tier = cell.tier
    ? tiers[cell.tier]
    : { label: "Tier unknown", description: "The source tier is unavailable." };
  const date = cell.asOf ? (
    <time dateTime={cell.asOf}>
      <span className="sr-only">As of </span>
      {dates.format(new Date(cell.asOf))}
    </time>
  ) : (
    "Date unknown"
  );

  return (
    <div className="flex flex-col items-center gap-1">
      <span className={leads ? "font-bold text-accent" : "font-normal"}>
        {leads && <span className="sr-only">Row leader, </span>}
        {numbers.format(cell.value)}
      </span>
      <span className="text-xs text-muted">
        <Tooltip content={tier.description}>
          <span className="border-b border-dotted">{tier.label}</span>
        </Tooltip>
      </span>
      {cell.sourceUrl ? (
        <a
          href={cell.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-accent underline underline-offset-2 hover:text-accent-hover"
        >
          <span className="sr-only">Source, </span>
          {date}
          <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
            <path d="M1 9 9 1M2 1h7v7" fill="none" stroke="currentColor" />
          </svg>
        </a>
      ) : (
        <span className="text-xs text-muted">{date}</span>
      )}
    </div>
  );
}

const pinned = "sticky left-0 z-10 bg-background pr-4 text-left text-sm font-medium";
const outlined = "border-x-[3px] border-accent bg-accent/[0.04]";

export function Scoreboard({ columns }: { columns: ScoreboardColumn[] }) {
  return (
    <div
      className="relative overflow-x-auto focus-visible:outline-accent"
      role="region"
      aria-label="Operator comparison"
      tabIndex={0}
    >
      <table className="w-full border-separate border-spacing-0 text-center tabular-nums">
        <caption className="sr-only">
          Robotaxi operators by measures led. Bold numbers mark row leaders.
        </caption>
        <thead>
          <tr>
            <th scope="col" className={`${pinned} border-y border-foreground`}>
              Measure
            </th>
            {columns.map(({ slug, name, isOverallLeader, disclosedCount }) => (
              <th
                key={slug}
                scope="col"
                className={`min-w-32 border-b px-2 py-4 text-base font-medium sm:min-w-36 sm:text-lg ${
                  isOverallLeader ? `${outlined} border-t-[3px]` : "border-y border-foreground"
                }`}
              >
                {name}
                {isOverallLeader && <span className="sr-only">, overall leader</span>}
                <span className="mt-1 block text-xs font-normal text-muted">
                  {disclosedCount} of {MEASURES.length} disclosed
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MEASURES.map((measure) => (
            <tr key={measure} className="group">
              <th scope="row" className={`${pinned} min-w-24 border-b border-border sm:min-w-40`}>
                <Tooltip content={measures[measure].description}>
                  <span className="border-b border-dotted border-muted">
                    {measures[measure].label}
                  </span>
                </Tooltip>
              </th>
              {columns.map((column) => (
                <td
                  key={column.slug}
                  className={`border-b px-1 py-5 text-lg sm:px-2 ${
                    column.isOverallLeader
                      ? `${outlined} border-b-border group-last:border-b-[3px] group-last:border-b-accent`
                      : "border-border"
                  }`}
                >
                  <Reading
                    cell={column.cells[measure]}
                    leads={column.leadingMeasures.includes(measure)}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
