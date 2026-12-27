"use client";

// OperatorTable: one row per deployment program (the thing on the road),
// operators as rows because the count exceeds the horizontal budget for
// columns. Every metric cell carries its as-of date via the row; empty
// cells render "not disclosed" because the emptiness is information.
// Disclosure quality and supervision are visible per row, per the site's
// attribution principle.

import { Tooltip } from "@/components/ui/Tooltip";
import { WideTable } from "@/components/ui/WideTable";
import { Term } from "@/components/ui/Term";
import {
  type LandscapeProgram,
  type DisclosureQuality,
  type Supervision,
  SUPERVISION_LABEL,
  QUALITY_LABEL,
  ROLE_LABEL,
} from "@/lib/landscape-types";
import type { Measure, ScoreboardCell } from "@/lib/scoreboard";
import { landscapeFigure, type LandscapeFigure } from "@/lib/landscape-figures";
import { TIER_LABEL, firstSentence } from "@/components/scoreboard/Scoreboard";

type CellsBySlug = Record<string, Partial<Record<Measure, ScoreboardCell>>>;
type NotesBySlug = Record<string, Partial<Record<Measure, string>>>;

function fmtInt(n: number | null): string | null {
  return n == null ? null : n.toLocaleString("en-US");
}

function fmtCompact(n: number | null): string | null {
  if (n == null) return null;
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(n >= 10_000_000_000 ? 0 : 1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1000)}K`;
  return n.toLocaleString("en-US");
}

function fmtDate(iso: string): string {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

// A figure the scoreboard supplied from a later publication: its own kind
// of evidence, date and source link beneath the number, because the row's
// badge speaks only for the snapshot. Any reviewed qualifier (a floor, an
// approximation, a narrower scope) is said there too.
function OwnProvenance({ f }: { f: LandscapeFigure }) {
  if (!f.fromScoreboard || (!f.ownProvenance && f.qualifiers.length === 0)) return null;
  const label = [f.tier ? TIER_LABEL[f.tier].short : null, f.asOf ? `as of ${fmtDate(f.asOf.slice(0, 10))}` : null].filter(Boolean).join(", ");
  return (
    <span className="block text-[11px] leading-tight text-muted">
      {f.ownProvenance && label !== "" && (
        <span className="block whitespace-nowrap">
          {f.sourceUrl ? (
            <a href={f.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline decoration-border underline-offset-2 hover:text-foreground">
              {label}
            </a>
          ) : (
            label
          )}
        </span>
      )}
      {/* The line the scoreboard shows for the same caveat: its first
          sentence. A stored note can run on into remarks written for the
          reviewer, and one did, on this page, the hour this shipped. */}
      {f.qualifiers.map((q) => (
        <span key={q} className="block max-w-[14rem] ml-auto whitespace-normal">
          {firstSentence(q) === q.trim() ? (
            q
          ) : (
            // The rest of the note is one hover away, as on the scoreboard:
            // a qualification past the first sentence is still the reader's
            // to see (Codex review, pull request 102).
            <Tooltip content={q}>
              <span className="cursor-help border-b border-dotted border-muted">{firstSentence(q)}</span>
            </Tooltip>
          )}
        </span>
      ))}
    </span>
  );
}

const QUALITY_STYLE: Record<DisclosureQuality, string> = {
  regulatory: "border-accent text-accent",
  earnings_disclosed: "border-accent/60 text-accent",
  company_disclosed: "border-border text-foreground",
  press_reported: "border-dashed border-muted text-muted",
  estimated: "border-dashed border-muted text-muted",
};

const SUPERVISION_STYLE: Record<Supervision, string> = {
  driverless: "bg-accent/10 text-accent",
  mixed: "bg-surface border border-border text-foreground",
  safety_operator: "bg-surface border border-border text-muted",
  human_is_legal_driver: "bg-border text-muted",
};

function Cell({
  value,
  approx,
}: {
  value: string | null;
  approx?: boolean;
}) {
  if (value == null) {
    return <span className="text-muted/70 text-xs italic">not disclosed</span>;
  }
  return (
    <span className="tabular-nums">
      {approx ? "~" : ""}
      {value}
    </span>
  );
}

export function OperatorTable({
  programs,
  scoreboardCells = {},
  caveats = {},
  scopeNotes = {},
}: {
  programs: LandscapeProgram[];
  scoreboardCells?: CellsBySlug;
  caveats?: NotesBySlug;
  scopeNotes?: NotesBySlug;
}) {
  const fig = (p: LandscapeProgram, column: "cities" | "vehicles" | "weeklyRides") =>
    landscapeFigure(column, p.snapshot ? { ...p.snapshot, source_url: p.snapshot.source?.url ?? null } : null, scoreboardCells[p.slug], { caveats: caveats[p.slug], scopeNotes: scopeNotes[p.slug] });
  // Sort: driverless public first, then by weekly rides desc, then vehicles.
  const sorted = [...programs].sort((a, b) => {
    const pa = (fig(a, "cities").value ?? 0) > 0 ? 1 : 0;
    const pb = (fig(b, "cities").value ?? 0) > 0 ? 1 : 0;
    if (pa !== pb) return pb - pa;
    const ra = fig(a, "weeklyRides").value ?? -1;
    const rb = fig(b, "weeklyRides").value ?? -1;
    if (ra !== rb) return rb - ra;
    return (fig(b, "vehicles").value ?? -1) - (fig(a, "vehicles").value ?? -1);
  });

  return (
    <WideTable regionClassName="-mx-4 sm:mx-0" label="Robotaxi operators, one row per program" hint="Scroll sideways to see all 7 columns." fitsFrom="lg">
      <table className="w-full min-w-[880px] text-sm border-collapse">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <th className="py-3 pr-4 font-medium">Operator</th>
            <th className="py-3 px-3 font-medium">
              <Term term="supervision_level">Supervision</Term>
            </th>
            <th className="py-3 px-3 font-medium text-right">Cities (public)</th>
            <th className="py-3 px-3 font-medium text-right">Vehicles</th>
            <th className="py-3 px-3 font-medium text-right">Weekly rides</th>
            <th className="py-3 px-3 font-medium text-right">Cumulative</th>
            <th className="py-3 px-3 font-medium">
              <Term term="disclosure_quality">Disclosure</Term>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {sorted.map((p) => {
            const s = p.snapshot;
            const partners = p.roles.filter((r) => r.company.slug !== p.lead.slug);
            return (
              <tr key={p.id} className="align-top">
                <td className="py-4 pr-4">
                  <p className="font-serif text-base text-foreground leading-snug">
                    {p.display_name}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {p.lead.ownership ?? p.lead.display_name}
                  </p>
                  {partners.length > 0 && (
                    <p className="mt-1 text-xs text-muted">
                      {partners
                        .map((r) => `${r.company.display_name} (${ROLE_LABEL[r.role].toLowerCase()})`)
                        .join(", ")}
                    </p>
                  )}
                </td>
                <td className="py-4 px-3">
                  {s?.supervision ? (
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${SUPERVISION_STYLE[s.supervision]}`}
                    >
                      {SUPERVISION_LABEL[s.supervision]}
                    </span>
                  ) : (
                    <Cell value={null} />
                  )}
                </td>
                <td className="py-4 px-3 text-right">
                  {(() => {
                    const cities = fig(p, "cities");
                    if (cities.value === null) return <Cell value={null} />;
                    // The snapshot's total is said beside a public count only
                    // when it is still the larger number.
                    const total = s?.cities_operating_total ?? null;
                    const showTotal = total !== null && total > cities.value;
                    // The provenance line sits outside the count's tooltip: it
                    // has a link and a tooltip of its own.
                    const count = (
                      <Tooltip
                        content={
                          <>
                            {cities.value} serving public riders
                            {showTotal && <>; {total} operating in total including employee-only or supervised markets</>}.
                          </>
                        }
                      >
                        <span>
                          <Cell value={fmtInt(cities.value)} />
                          {showTotal && <span className="text-muted text-xs"> / {total}</span>}
                        </span>
                      </Tooltip>
                    );
                    return (
                      <>
                        {count}
                        <OwnProvenance f={cities} />
                      </>
                    );
                  })()}
                </td>
                <td className="py-4 px-3 text-right">
                  {(() => {
                    const vehicles = fig(p, "vehicles");
                    return (
                      <>
                        <Cell value={fmtInt(vehicles.value)} approx={vehicles.approx} />
                        <OwnProvenance f={vehicles} />
                      </>
                    );
                  })()}
                </td>
                <td className="py-4 px-3 text-right">
                  {(() => {
                    const rides = fig(p, "weeklyRides");
                    return (
                      <>
                        <Cell value={fmtCompact(rides.value)} />
                        <OwnProvenance f={rides} />
                      </>
                    );
                  })()}
                </td>
                <td className="py-4 px-3 text-right">
                  <Cell value={fmtCompact(s?.cumulative_rides ?? null)} />
                </td>
                <td className="py-4 px-3">
                  {s ? (
                    <Tooltip
                      content={
                        <div className="flex flex-col gap-2">
                          <p>{s.notes ?? QUALITY_LABEL[s.disclosure_quality]}</p>
                          <p className="text-xs text-muted">As of {fmtDate(s.snapshot_date)}</p>
                          {s.source && (
                            <a
                              href={s.source.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-accent underline hover:text-accent-hover"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {s.source.publisher}
                            </a>
                          )}
                        </div>
                      }
                    >
                      <span
                        className={`inline-flex rounded border px-2 py-0.5 text-xs whitespace-nowrap ${QUALITY_STYLE[s.disclosure_quality]}`}
                      >
                        {QUALITY_LABEL[s.disclosure_quality]}
                        <span className="ml-1.5 text-muted">{fmtDate(s.snapshot_date)}</span>
                      </span>
                    </Tooltip>
                  ) : (
                    <Cell value={null} />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </WideTable>
  );
}
