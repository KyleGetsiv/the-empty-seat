# Lane 47: a World view on the landscape map, with countries shaded

Asked by Kyle on 2026-12-28: "Looks like the landscape map isn't tracking any areas outside of the US. Should we change that? We can apply the shading to non-US countries instead of states."

The page did have a world map, near the bottom under "China and the export", unshaded. Once the United States map moved to the top (lane 45) it was the only one a reader saw.

His answers to two questions:

- Layout: **one map with a United States / World switch**, opening on the United States.
- The United States on the World view: **as one country**, in the shade of its most advanced state.

## What is built

- `components/landscape/OperatorMapClient.tsx` holds the switch. Each view is its own map (they differ in projection and frame). The page passes every city once; the United States view takes the ones in the United States.
- **Country shading**, `lib/country-tiers.ts` (pure) and `lib/country-fill-layer.ts`: a country takes the highest tier any of its cities has reached, by the rule that shades a state. A city's country is the code on its row; no border decides it.
- **Which programs shade a country** (changed in review). Supervision is on file per program, not per city. A program marked "mixed" is driverless in some markets and not others, and the record does not say which, so on this view it shades no country. Only a program that is driverless in every market on record counts, and never in a city where a human drives every car. On today's seed that means Waymo, Zoox, Apollo Go and DiDi shade; Tesla, Pony.ai, WeRide and May Mobility do not. Shading Saudi Arabia, Croatia or the Emirates by WeRide or Pony.ai needs supervision recorded per city, which is a migration.
- **Outlines**, `public/world-countries.json`: Natural Earth (public domain), cut to a code and a name per country, 197 KB. The 1:110m set, with the 1:50m shape for small places it leaves out (Hong Kong, Singapore). Fetched only when the World view opens. Borders are as Natural Earth draws them.
- **The opening frame** of the World view is the box that holds every city, so a phone shows the United States and East Asia together.
- **Markers, on both views.** Far out, a country's cities are a few pixels apart. Within a group of overlapping cities each operator now gets one marker that stands for its cities there, drawn in its most advanced status, and the operators are set side by side. Groups whose markers would touch are joined. Zooming in separates them. A marker's popup names up to three cities and says how many it stands for. This replaces lane 45's one marker per city on the landscape map. The deep dive maps keep a marker per city.
- The legend says "Country shading" on the World view, and that a shaded country can mean one city.
- The second map under "China and the export" is removed; a line there points to the World view. The list of cities under the map names every city in both views.

No migration, no new package, no data change.

## Not seen drawn

The cloud browser has no WebGL. Stand-in pictures of four cases (World and United States, phone and desktop) were drawn from the same grouping function with cities at real coordinates: no two markers touched in any of them.

## Tests

`scripts/test-world-view.ts`; `MIN_TEST_FILES` 63.
