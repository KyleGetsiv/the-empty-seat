"use client";

// Waymo unit economics: one vehicle, one year, with inputs the reader can
// change. Rendered on the server at the starting values, so every figure is
// in the page as text; in the browser, typing an input reworks the statement.
// Spec: plans/lane-67-unit-economics.md. Arithmetic: lib/waymo-unit-economics.ts.
//
// Kinds of number, kept visibly apart: the vehicle's cost is a third
// party's estimate, linked to its source and marked as an estimate; every
// input is an assumption with where its starting value comes from; every
// figure in the statement is a model value, marked "model" and never bold.

import { useState } from "react";
import { Term } from "@/components/ui/Term";
import { WideTable } from "@/components/ui/WideTable";
import { PAGE_COPY } from "@/lib/page-copy";
import { INPUTS, LINES, RIDES_INPUT, START, modelDollars, modelShare, modelYears, readInput, readRides, unitStatement, unitTakeaway, type Assumptions, type UnitRides, type UnitVehicle } from "@/lib/waymo-unit-economics";

interface Props {
  vehicles: readonly UnitVehicle[];
  rides: UnitRides | null;
}

const COPY = PAGE_COPY.unitEconomics;
const link = "underline decoration-border underline-offset-2 hover:text-accent";
const tag = "ml-1 text-xs font-normal text-muted";
const stub = "w-40 min-w-40 max-w-40 py-2 pr-2 text-left font-normal text-foreground sm:w-64 sm:min-w-64 sm:max-w-64";
const num = "min-w-[7rem] px-2 py-2 text-right font-normal text-foreground sm:px-3";
const field = "w-28 rounded border border-border bg-white px-2 py-1 text-right text-sm tabular-nums text-foreground";

export function UnitEconomics({ vehicles, rides }: Props) {
  const startTyped = { rides: rides ? String(rides.value) : "", ...Object.fromEntries(INPUTS.map((i) => [i.key, String(i.start)])) } as Record<string, string>;
  const [typed, setTyped] = useState<Record<string, string>>(startTyped);
  if (vehicles.length === 0 || !rides) return null;

  // What was typed, read. An input that cannot be used keeps its starting
  // value in the arithmetic and says why beside the inputs.
  const problems: string[] = [];
  const inputs: Assumptions = { ...START };
  for (const spec of INPUTS) {
    const r = readInput(spec, typed[spec.key]);
    if ("problem" in r) problems.push(r.problem);
    else inputs[spec.key] = r.value;
  }
  const readR = readRides(typed.rides);
  if ("problem" in readR) problems.push(readR.problem);
  const ridesPerDay = "value" in readR ? readR.value : rides.value;
  const statements = vehicles.map((v) => unitStatement(ridesPerDay, v.cost, inputs));
  const set = (key: string, value: string) => setTyped((t) => ({ ...t, [key]: value }));

  return (
    <section className="mt-16" aria-labelledby="unit-economics">
      <h2 id="unit-economics" className="scroll-mt-20 font-serif text-2xl text-foreground">
        <Term term="unit_economics">{COPY.heading}</Term> <span className={tag}>model</span>
      </h2>
      <p className="mt-3 max-w-2xl text-base leading-relaxed text-foreground" aria-live="polite">
        {unitTakeaway(vehicles[0], statements[0])}
      </p>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{COPY.notProfit}</p>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
        {COPY.credit}{" "}
        <a href={INPUTS.find((i) => i.basis === "duan")?.source?.url} target="_blank" rel="noopener noreferrer" className={link}>
          {INPUTS.find((i) => i.basis === "duan")?.source?.label}
        </a>
        .
      </p>

      <WideTable className="mt-8" label="Waymo unit economics, one vehicle for one year, a column for each vehicle with a cost estimate on file" hint={COPY.scrollHint} fitsFrom="md">
        <table className="w-max border-separate border-spacing-0 text-sm tabular-nums">
          <caption className="mb-2 text-left text-xs text-muted">{COPY.perYear}</caption>
          <thead>
            <tr>
              <th scope="col" className={`${stub} border-b border-border text-xs uppercase tracking-wide text-muted`}>
                Line
              </th>
              {vehicles.map((v) => (
                <th key={v.name} scope="col" className={`${num} border-b border-border text-xs uppercase tracking-wide text-muted`}>
                  {v.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" className={`${stub} border-b border-border`}>
                {COPY.vehicleCost} <span className={tag}>estimate</span>
              </th>
              {vehicles.map((v) => (
                <td key={v.name} className={`${num} border-b border-border`}>
                  {v.costText}
                  <span className="block text-xs text-muted">
                    {v.estimateBy ? `${v.estimateBy}, ` : ""}
                    <a href={v.source.url} target="_blank" rel="noopener noreferrer" className={link}>
                      {v.source.label}
                    </a>
                    {v.source.tierWord ? `, ${v.source.tierWord}` : ""}
                  </span>
                </td>
              ))}
            </tr>
            {LINES.map((line) => (
              <tr key={line.key}>
                <th scope="row" className={`${stub} ${line.kind === "result" ? "border-t border-border" : ""}`}>
                  {line.term ? <Term term={line.term}>{line.label}</Term> : line.label} <span className={tag}>model</span>
                </th>
                {statements.map((s, i) => (
                  <td key={vehicles[i].name} className={`${num} ${line.kind === "result" ? "border-t border-border" : ""}`}>
                    {modelDollars(line.kind === "cost" ? -(s[line.key] as number) : (s[line.key] as number))}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row" className={`${stub} border-t border-border`}>
                {COPY.shareBefore} <span className={tag}>model</span>
              </th>
              {statements.map((s, i) => (
                <td key={vehicles[i].name} className={`${num} border-t border-border`}>
                  {modelShare(s.marginBefore)}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row" className={stub}>
                {COPY.shareAfter} <span className={tag}>model</span>
              </th>
              {statements.map((s, i) => (
                <td key={vehicles[i].name} className={num}>
                  {modelShare(s.marginAfter)}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row" className={stub}>
                {COPY.payback} <span className={tag}>model</span>
              </th>
              {statements.map((s, i) => (
                <td key={vehicles[i].name} className={num}>
                  {modelYears(s.paybackYears)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </WideTable>

      <h3 id="unit-inputs" className="mt-10 font-serif text-xl text-foreground">
        {COPY.inputsHeading}
      </h3>
      <ul className="mt-4 max-w-2xl divide-y divide-border border-y border-border">
        <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
          <label htmlFor="ue-rides" className="text-sm text-foreground">
            {RIDES_INPUT.label}
            <span className="block text-xs text-muted">
              {COPY.ridesNote} {rides.asOf},{" "}
              <a href="#rides-per-vehicle" className={link}>
                rides per vehicle
              </a>
            </span>
          </label>
          <input id="ue-rides" inputMode="decimal" className={field} value={typed.rides} onChange={(e) => set("rides", e.target.value)} />
        </li>
        {INPUTS.map((spec) => (
          <li key={spec.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
            <label htmlFor={`ue-${spec.key}`} className="text-sm text-foreground">
              {spec.label}
              {spec.unit ? <span className="text-muted"> ({spec.unit})</span> : null}
              <span className="block text-xs text-muted">
                {spec.source ? (
                  <>
                    {spec.basis === "duan" ? COPY.fromDuan : COPY.fromSite}{" "}
                    <a href={spec.source.url} target="_blank" rel="noopener noreferrer" className={link}>
                      {spec.source.label}
                    </a>
                  </>
                ) : (
                  COPY.fareNote
                )}
              </span>
            </label>
            <input id={`ue-${spec.key}`} inputMode="decimal" className={field} value={typed[spec.key]} onChange={(e) => set(spec.key, e.target.value)} />
          </li>
        ))}
      </ul>
      {problems.length > 0 && (
        <ul className="mt-3 max-w-2xl text-sm text-foreground" role="alert">
          {problems.map((p) => (
            <li key={p}>{p} The starting value is used.</li>
          ))}
        </ul>
      )}
      <p className="mt-4">
        <button type="button" onClick={() => setTyped(startTyped)} className="rounded border border-border px-3 py-1.5 text-sm text-foreground hover:border-accent hover:text-accent">
          {COPY.reset}
        </button>
      </p>
    </section>
  );
}
