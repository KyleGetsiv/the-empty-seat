# Lane 45: the landscape map, higher, smaller markers, none hidden

Asked by Kyle on 2026-12-28, after seeing the new colors live. One pull request. No data change, no migration, no new package.

His three asks:

1. "The map should be closer to the top of the landscape tab." The map section moves from fifth to first, straight after the page's opening, and the space between the two is cut.
2. "Make the dots a little smaller." A filled marker goes from 6.5px to 5px in radius, a ringed one to the same width, and the white halo from 9px to 7px.
3. Waymo could not be seen in the Bay Area: "Maybe the dot is just covered by the tesla dot? They need to both be visible, like how you show las vegas."

## Why markers were hidden

Each city row is drawn at its own point. Two operators in one city share a point, and at the map's opening zoom neighbouring cities are a few pixels apart, so the marker drawn last covered the others. Las Vegas showed two only because its two rows happen to carry slightly different points.

## The fix

`lib/marker-spread.ts`, pure. In screen pixels: markers closer than one marker's width and a pixel are one group. Two sit left and right of their middle. Three or more go on a ring around it. A marker with no neighbour is not moved. It runs when the map loads and after each zoom, so markers set apart far out return to their cities as the reader zooms in. The order is fixed, by program then city, so the picture is the same on every load.

- Both landscape maps get it (the United States and the world).
- The state shading still uses each city's true point.
- The paragraph above the map says a marker can sit a little off its city.

Not done: the Waymo, Tesla and Zoox deep dive maps. Each shows one operator, so two of its markers overlap only when two of its own cities are close.

Known limit: one pass. A group that is spread can end up touching a marker that was not part of it.

Not seen drawn: the cloud browser has no WebGL. A stand-in picture of the opening view was drawn from the same function before review.

## Tests

`scripts/test-marker-spread.ts`; `MIN_TEST_FILES` 62.

## Lane 46, the same day: the deep dive maps match

Kyle: "Yeah i want them matched. Lets also get the maps above the list of cities in the deep dive pages."

- The Waymo map and the Tesla and Zoox maps take the landscape map's marker sizes and its spreading, through one shared function, `spreadOnMap`. This replaces "Not done: the deep dive maps" above.
- On the Waymo map, live and announced cities are spread as one set. Service areas stay at each city's true point and true size; zoomed in, a marker is back inside its area.
- On `/waymo`, the map moves above the list of cities by launch date. The order is now map, its city list, the launch timeline, the California chart.
- On `/tesla` and `/zoox` the map was already above both city lists ("When each city opened" and "Cities"). Nothing moved there. The small "City records counted" line in the opening is the sourcing for the sentence above it and stays where it is.
