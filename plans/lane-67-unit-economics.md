# Lane 67: Waymo unit economics

Asked for by the owner on 2026-12-29: "I also want to add some sort of unit
economics section, where we use vehicle costs, revenue and utilization
metrics to infer unit economics. We should borrow some of the concepts and
structures from fred duan's substack, robonomics."

## The owner's answers (2026-12-29)

- Vehicle cost: Morgan Stanley's estimate (about $125,000 per Ojai, about
  $200,000 per Jaguar I-PACE).
- Where: the financials page, renamed "Estimated financials and unit
  economics".
- Which operators: Waymo only.
- Cost lines: Freda Duan's figures, credited, adjustable.

## Parts

- **67a (merged, pull request 181): the cost.** Both estimates entered
  through the vehicles route (write run 52631349379).
- **67b (this pull request): the model and the new name.**

## What was read

Freda Duan, "Waymo: Unit Economics", Robonomics, September 2024
(robonomics.substack.com/p/waymo-unit-economics), and her December 2025
update. Her structure: ride revenue per trip; remote assistance as people
per car; insurance as a share of revenue; charging at a price per kWh;
cleaning as visits a week at a price each; repairs a year; then the
vehicle's cost over about four years. She gives no cost for a remote worker
and no energy per mile.

## What 67b builds

One vehicle, one year, on `/waymo/financials`, after rides per vehicle.

- Ride revenue: paid rides per vehicle per day, times 365, times the fare.
  Rides start at this site's own model figure for the latest fleet date.
  The fare starts at the revenue build's $20.
- Five running costs, in her order, each one multiplication or division.
- The vehicle's cost spread over its years in service: a column for each
  vehicle in service with a cost on file.
- What is left before and after the vehicle's cost, as dollars and as a
  share of fares, and the years of running that pay for the vehicle.

Where each starting value comes from is printed beside its input:

| Input | Start | From |
|---|---|---|
| Vehicles per remote worker | 5 | Duan |
| Cost of a remote worker, a year | $45,000 | this site, near the Bureau of Labor Statistics median pay for customer service representatives |
| Insurance, share of revenue | 10% | Duan |
| Miles per vehicle, a year | 35,000 | Duan |
| Energy per mile | 0.44 kWh | this site, the EPA rating for the Jaguar I-PACE |
| Price of electricity | $0.24 per kWh | Duan |
| Cleanings a week | 2.5 | Duan (the middle of her 2 to 3) |
| Cost of a cleaning | $40 | Duan (the middle of her $30 to $50) |
| Repairs, a year | $2,000 | Duan |
| Years in service | 4 | Duan |

## Rules it follows

- It is a model: marked "model" on every line, never bold, never on the
  scoreboard, in a ranking, in the data files or in the changelog.
- It is not called a profit or a margin. Depots, field staff, rider
  support, software and overhead are left out because nothing on file
  states them, and the section says so above the table.
- The vehicle's cost is shown as an estimate, with who made it and a link.
- With no cost on file or no rides-per-vehicle figure, the section and its
  link are absent.

## What the owner should see

- The page's heading reads "Estimated financials and unit economics". The
  button on `/waymo` reads "Open estimated financials and unit economics".
- A link "Unit economics, a model of one vehicle for one year." at the top.
- A section "Unit economics" with a first sentence worked out from the
  figures, a table with a column for the Ojai and one for the Jaguar
  I-PACE, and a list of inputs that rework the table as they are typed.
- The methodology page's Models section names three models, and its
  version log gains 1.6.

## What must not change

The revenue build, rides per vehicle, the miles split, the scoreboard, the
data files. The page's address stays `/waymo/financials`.

## Acceptance tests (`scripts/test-unit-economics.ts`)

1. Each line is one multiplication or division of the inputs.
2. A vehicle that cannot pay for itself is said to; nothing divides by zero.
3. The first sentence says "model" before any number and never says profit
   or margin.
4. Every input says where its starting value comes from; a bad entry never
   reaches the arithmetic.
5. A column only for a vehicle in service with a cost on file.
6. The starting rides figure is the site's own, for the latest fleet date.
7. Marked a model, never bold, drawn only with its inputs on file, kept
   out of the data files.

Two older tests are re-pointed to the page's new name
(`test-waymo-revenue.ts`, `test-waymo-utilization.ts`). Nothing they guard
is loosened.

## For the owner to weigh

At the starting values the model leaves most of the fare after the costs
listed. That is a property of the list, which is short. A reader who knows
the business will ask about depots and field staff first. The section says
they are left out; a later step could add one line for them once there is
a source.
