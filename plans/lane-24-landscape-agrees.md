# Lane 24: the landscape table agrees with the scoreboard

Found reading the live site on 2026-12-26. Not in the owner's list for the night; built under "keep going on launch scope" and "fix and report".

## Problem

`/landscape` and `/` are both in the navigation and said different things about the same operators on the same day. The landscape table read each program's snapshot (August 2026). The scoreboard also reads the figures published since.

| Operator | Landscape said | Scoreboard said |
| --- | --- | --- |
| Waymo One | 11 cities, 3,000 vehicles, 500K weekly rides | 15 cities, 7,000, 925,000 |
| Tesla Robotaxi | 7 cities | 6, then 8 after tonight |
| Pony.ai | 1,975 vehicles | 2,768 |
| WeRide | 2,200 vehicles | 2,300 |

## Goal

Where the scoreboard has a figure for an operator, the landscape table shows that figure.

## What the owner should see

`/landscape`, "The operators": for the six ranked operators, Cities, Vehicles and Weekly rides match the scoreboard. A figure newer than the row's snapshot has "as of Dec 2026" in small type beneath it. Operators the scoreboard does not rank (Avride, May Mobility, Motional, Uber, Didi) are unchanged. The Cumulative column (rides to date) is unchanged: the scoreboard has no such row.

## How

`lib/landscape-figures.ts`, one pure function: the scoreboard's cell when it holds a value, otherwise the snapshot's number. The page reads the scoreboard's live input and hands its cells to the table; if that read fails the table shows snapshots, as before. The table's sort uses the same figures.

## Must not change

The scoreboard, its measures, its tiers or its ranking. Any stored data. The supervision groups, the chart, the maps, the essays. A snapshot figure the scoreboard withholds for want of a source is still shown here, as it was before; that is a separate question for the owner.

## Acceptance tests (`scripts/test-landscape-figures.ts`)

1. With an August snapshot and December scoreboard cells, each of the three columns returns the scoreboard's number and its date.
2. A scoreboard figure dated the same day as the snapshot carries no separate date.
3. With no scoreboard cell, or an empty one, the snapshot's number is returned, with the tilde rule it had.
4. The page passes the cells to the table inside a try, and the table no longer formats the three snapshot fields directly.

## As built (2026-12-26)

Codex found two gaps in the first version, both fixed. A figure taken from the scoreboard that comes from a later publication now shows its own kind of evidence, date and source link beneath the number, and never rides on the snapshot's badge (which names the August source). A reviewed caveat (a floor, an approximation) or a scope narrower than the whole service is shown beneath the figure it qualifies, as on the scoreboard. Acceptance tests 5 and 6 cover these.
