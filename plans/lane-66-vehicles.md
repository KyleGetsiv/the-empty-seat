# Lane 66: a vehicles section on each deep dive

Date: 2026-12-29

The owner, 2026-12-29: "I want to have a section on the vehicles. So for
Waymo, we're going to need to have something on all of the vehicles they
have, and the same for Tesla and the same for Zoox."

## His answers (two cards, 2026-12-29)

- Which vehicles: in service with riders, and announced but not yet in
  service. Not test fleets, not retired vehicles.
- Each entry holds: maker and hardware, and cost per vehicle.
- Cost: "we can do some digging and some estimates and get third-party
  estimates on the vehicle cost, assuming we don't have first-party
  disclosures." Shown as one best estimate per vehicle, marked as an
  estimate, with its source.
- Layout: undecided. He supplies the pictures himself.
- Pictures: dropped in the chat; Claude adds them to the site's files.
- A page comparing vehicles across operators: later.
- Start: research now, the table next.

## Parts

- **66a (this pull request): the schema.** Migration 0027, two tables. The
  owner merges it.
- **66b: the entry route.** A file of vehicles and facts in `data/vehicles/`,
  read by a workflow that fetches each source, confirms the quote and
  writes the row, as the city route does. No figure is typed into the
  database by hand.
- **66c: the section.** `components/deepdive/Vehicles.tsx`, on `/waymo`,
  `/tesla` and `/zoox`, with a "Vehicles" link in each page's row of
  section links. The six pictures go into `public/vehicles/`.

## The rule this follows

A number that can reach a page needs a source, an as-of date and a tier.
So a vehicle's words (name, maker, base vehicle, driver system, status) are
one row with one source, and each number is its own row with its own
source. A third party's cost estimate is stored as an estimate: named,
dated, tiered as press, and shown with the word "estimate". It is never
called disclosed, never bold, and never on the scoreboard, in a ranking or
in the data files. A company's own statement is never stored as an
estimate (the table refuses it).

"One best estimate" means the site chooses among estimates. The choice is
the owner's: the research below lists what was found for each vehicle and
a proposed pick, and he confirms the picks before 66b writes them.

## Schema (0027)

`vehicles`: company, program, slug, name, status (`in_service` or
`announced`), maker, base_vehicle, driver_system, summary, the row's
source, date and tier, image_path (a file under `/vehicles/`), image_credit,
sort_order, is_published. Public only when published and sourced.

`vehicle_facts`: vehicle, fact (a short name: `seats`, `cameras`, `lidars`,
`radars`, `battery_kwh`, `top_speed_mph`, `cost_usd`), value, bound,
is_estimate, stated_by, as_of, source, tier, quote_text, note. One row per
fact per vehicle. Source, date and tier are required. Public only through a
public vehicle.

Fact names are not a fixed list in the database, so a new kind of fact
does not need a migration; the site's code lists the facts it shows.

Tried on an in-memory Postgres before the pull request: applied twice
without error; refused a second row for one fact, a fact with no source, a
fact with no date, a company figure marked as an estimate, a status
outside the two, a repeated slug, and a picture outside `/vehicles/`;
facts are removed with their vehicle.

## Research so far (2026-12-29), to be confirmed quote by quote in 66b

Every line below is press unless marked. Nothing here is entered yet.

### Waymo

**Jaguar I-PACE, fifth-generation Waymo Driver. In service.**
- Sensors: 29 cameras, 6 radars, 5 lidars (Business Insider, via AOL,
  https://www.aol.com/articles/waymo-riders-getting-spacious-robotaxi-111901278.html).
- Waymo's primary robotaxi since 2020 (The Next Web,
  https://thenextweb.com/news/waymo-ojai-robotaxi-geely-sixth-generation-fleet-cost).
- Cost, no company figure. Estimates found: about $150,000 (It Can Think,
  https://itcanthink.substack.com/p/the-first-mass-produced-robotaxi);
  $150,000 to $200,000 (Gary Black, via
  https://www.aol.com/articles/gary-black-thinks-waymos-ojai-013103071.html);
  $120,000 to $200,000 (Computerworld,
  https://www.computerworld.com/article/4181420/why-waymo-settled-for-the-wrong-car.html).
  Proposed pick: about $150,000, the figure most of them centre on.

**Ojai, built by Zeekr (Geely), sixth-generation Waymo Driver. In service.**
- Sensors: 13 cameras, 4 lidars, 6 radars, external audio receivers
  (TechCrunch, May 28, 2026,
  https://techcrunch.com/2026/05/28/waymos-newest-robotaxi-is-chinese-made-built-to-make-money-and-now-accepting-riders/).
  Waymo's own post on the sixth-generation Driver (company):
  https://waymo.com/blog/2026/02/ro-on-6th-gen-waymo-driver.
- Seats four riders (Business Insider, via AOL, as above).
- Timeline: driverless operation began February 2026; select riders in San
  Francisco, Los Angeles and Phoenix on May 28, 2026; all riders there in
  August 2026 (Electrek, https://electrek.co/?p=480725).
- Cost, no company figure. Estimates found: about $75,000 delivered (Gary
  Black, as above); "around $75,000 per unit, fully equipped" (CBT News,
  https://www.cbtnews.com/waymo-vs-tesla-who-owns-the-robotaxi-future/);
  the sixth-generation Driver under $20,000 on top of the vehicle
  (Electrek, https://electrek.co/2026/02/12/waymo-begins-fully-autonomous-ops-with-6th-gen-driver-targets-1m-weekly-rides/).
  Proposed pick: about $75,000.

**Hyundai Ioniq 5, sixth-generation Waymo Driver. Announced.**
- Partnership announced October 2024; built in Georgia (NBC News,
  https://www.nbcnews.com/business/autos/waymo-add-hyundai-evs-robotaxi-fleet-new-multiyear-deal-rcna174058).
- Deliveries to Waymo scheduled to begin in the fourth quarter of 2026, per
  Hyundai's investor day as reported
  (https://www.wavy.com/automotive/hyundai-prepares-to-supply-waymo-robotaxis-this-year/amp/).
  Hyundai's own investor day material would be the better source.
- Cost: "over $50,000 per unit" (Gary Black, as above). It is not clear
  that this includes the Driver. Proposed: no cost shown until a clearer
  estimate is found.

### Tesla

**Cybercab. In service in Austin.**
- Two seats, no steering wheel or pedals, cameras only; launched in Austin
  on September 3, 2026 (Built In, https://builtin.com/articles/tesla-cybercab).
- First unit February 2026, continuous production from April 2026 at
  Gigafactory Texas (IBTimes,
  https://www.ibtimes.com.au/tesla-cybercab-sale-autonomous-robotaxi-1879156).
- Price: Elon Musk said in October 2024 it would cost under $30,000
  (TechCrunch and others). That is a company statement about price, a
  target, and is not a cost. Tesla's own filings and site are to be checked
  for a stated price before anything is entered.

**Model Y. In service.**
- Not researched yet: camera count, seats, price.

### Zoox

**Zoox robotaxi, built by Zoox in Hayward, California. In service.**
- Four seats, bidirectional, four-wheel steering, up to 75 miles per hour,
  a 133 kWh battery (TechCrunch, December 2020,
  https://techcrunch.com/2020/12/14/amazons-zoox-unveils-electric-robotaxi-that-can-travel-up-to-75-mph).
- Sensors: cameras, radars, lidars and infrared. One report gives "40
  cameras, radars, lidars, and infrared sensors"; whether 40 counts cameras
  or every sensor is unclear, so no count is proposed yet.
- Hayward factory: built for 10,000 robotaxis a year (TechCrunch, June
  2025; Fortune).
- Cost: no company figure and no usable estimate found. Zoox's technology
  chief has called the cost "significant". Proposed: not disclosed, no
  estimate shown, until one is found.

## The pictures

Six line drawings sent by the owner in the chat on 2026-12-29. They are
drawings, not photographs, and the section should say "Illustration".
Sensor positions in a drawing are not a claim about the vehicle.

| File as sent (uploads) | Vehicle | File on the site |
|---|---|---|
| 129a4b9e-image.png | Waymo, Jaguar I-PACE | /vehicles/waymo-jaguar-i-pace.png |
| 5d14a5e6-image.png | Waymo, Ojai | /vehicles/waymo-ojai.png |
| 148566cd-image.png | Waymo, Hyundai Ioniq 5 | /vehicles/waymo-hyundai-ioniq-5.png |
| d422afa6-image.png | Zoox robotaxi | /vehicles/zoox-robotaxi.png |
| 001212d6-image.png | Tesla, Cybercab | /vehicles/tesla-cybercab.png |
| de2fe5b0-image.png | Tesla, Model Y | /vehicles/tesla-model-y.png |

## What the owner should see, when all three parts are in

On each deep dive, a "Vehicles" section: a card per vehicle with its
drawing, its name and status, who makes it and what it is built on, its
sensors and seats with a source link on each number, and its cost, marked
"estimate" where the company has stated none, or "not disclosed" where no
estimate was found.

## Open, for the owner

- Confirm or change the proposed cost picks.
- Whether the drawings are his own work, and the credit line he wants.

## 66b as built (2026-12-29)

Goal: a vehicle or a number about it reaches the database only from a file
in `data/vehicles/`, after its quote is confirmed on the live page.

What the owner sees: nothing on the site yet (66c draws the section). In
the database after a write run: six rows in `vehicles` (Waymo's Ojai,
Jaguar I-PACE and Hyundai Ioniq 5; Tesla's Model Y and Cybercab; the Zoox
robotaxi) and eight rows in `vehicle_facts`.

What must not change: no page, no scoreboard figure, no other table.

Acceptance tests (`scripts/test-vehicles.ts`):
1. A quote states a count only when the number sits beside the thing
   counted; a cost only as dollars.
2. An entry needs a dated source, a tier and a quote; an estimate is never
   a company's or regulator's own figure; a cost nobody at the company
   stated must be marked an estimate.
3. A fact cites its own page or the vehicle's; the page names the vehicle.
4. A run that skipped anything fails.
5. Every quote is confirmed before the first write; the script writes only
   `vehicles`, `vehicle_facts` and `sources`; a dry run touches no database.
6. Every file in `data/vehicles/` is valid and every picture it names is in
   `public/vehicles/`.

Sources changed from the research notes above: the Ioniq 5 cites Waymo's
own post; the Zoox robotaxi cites TechCrunch's 2025-09-10 launch report for
the vehicle and the 2020 report for its numbers; Tesla's Model Y cites
TechCrunch's 2025-06-22 launch report.

Still the owner's call: cost per vehicle. Morgan Stanley, as reported by
The Next Web on 2026-05-28: about $125,000 per Ojai, about $200,000 per
Jaguar I-PACE. Gary Black, as reported by Benzinga (no date on the page):
$75,000 and $150,000 to $200,000.

## 66c as built (2026-12-29)

Goal: each of the three deep dives shows its operator's vehicles.

What the owner sees: a "Vehicles" link in the row of section links on
`/waymo`, `/tesla` and `/zoox`, and a section of cards. Each card: his
drawing, marked "Illustration" with no credit line; the name; in service or
announced, with the source; maker and driving system; then the numbers on
file, each with its own source link. Waymo has three cards, Tesla two, Zoox
one. No cost yet.

What must not change: every other section, the scoreboard, the data files.

Acceptance tests (`scripts/test-vehicle-views.ts`):
1. A number prints with its unit and its bound ("up to 75 mph").
2. A card carries the vehicle's source and each number's own; press says
   press, a company's own says nothing.
3. Nothing without a source, a date and a tier reaches a card.
4. Vehicles keep their set order; the first sentence is counted.
5. The drawing is marked as an illustration, with no credit; links open in
   a new tab; nothing is drawn with no vehicle on file.
6. Each page draws the section and its link only when there is a vehicle.

## Cost per vehicle: the owner's pick (2026-12-29, lane 67a)

The owner chose Morgan Stanley's estimate, as reported by The Next Web on
2026-05-28: about $125,000 per Ojai and about $200,000 per Jaguar I-PACE.
`data/vehicles/2026-12-29-cost.json` enters both as a third party's
estimate, approximate, each with its own quoted words. No code changes.

What the owner sees: on `/waymo`, the Ojai and Jaguar I-PACE cards gain a
"Cost per vehicle" line, "about $125,000, estimate by Morgan Stanley" and
"about $200,000, estimate by Morgan Stanley", each linked to the report and
marked press. In the database: two new rows in `vehicle_facts`.

Acceptance: the file passes `scripts/test-vehicles.ts` (test 6), a dry run
of "Update vehicles" confirms both quotes, and a write run enters two rows.

## The owner's second pass (2026-12-29, lane 68a)

"Remove the 'illustration' title and white background, i want the sketch
to just kind of float on the page without a border or box. You don't need
to say that each number has links and you can just say 'source' after each
data point. Just use ~ instead of 'about'. Put the jaguar pace above the
zeekr model in the order too. You can remove the 'driving system' since I
don't think it is relevant, same goes for things like top speed and
battery stats. Try to get a vehicle cost estimate for all of them, just
call it 'estimated cost'."

What changes:
- The drawings are re-exported from his files with their transparent
  backgrounds kept (they had been flattened onto white). No caption, box
  or border.
- A source is the word "source", a link. The publisher, the date, the tier
  and who made an estimate move into the link's hover text and its name
  for a screen reader. The first sentence about links is gone; the counted
  one stays.
- "~" for an approximate number, here and in the unit economics table.
- A card shows maker, seats, cameras, lidars, radars and cost. The driving
  system, top speed and battery stay on file and off the card.
- A third party's cost is labeled "Estimated cost".
- `data/vehicles/2026-12-29-order.json` puts the Jaguar I-PACE first.

What must not change: what is on file, the route's rules, the unit
economics arithmetic.

Acceptance: `scripts/test-vehicle-views.ts` tests 1, 2, 5 and 7 as
rewritten; a dry run of the order file confirms every quote; after the
write run the Jaguar I-PACE is the first Waymo card.

Not in this lane: cost estimates for the other four vehicles. The
estimates found disagree or sit on pages too weak to cite; the owner picks.

## Cost for the Cybercab and the Zoox robotaxi (2026-12-29, lane 69b)

The owner chose Wells Fargo's estimates for both: about $50,000 for the
Cybercab and about $350,000 for the Zoox robotaxi. The Hyundai Ioniq 5 and
the Model Y stay without a cost. `data/vehicles/2026-12-29-wells-fargo-cost.json`
enters the two, cited to a secondary report (The Inference, 2026-12-21)
that credits Wells Fargo. No stronger page stating the figures was found;
the owner accepted that until one turns up. No code changes.

What the owner sees: "Estimated cost ~$50,000" on the Cybercab card and
"Estimated cost ~$350,000" on the Zoox card, each with a source link.

Acceptance: the file passes `scripts/test-vehicles.ts`; a dry run confirms
both quotes on the page; a write run enters two rows.

