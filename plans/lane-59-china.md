# Lane 59: the China paragraph with sources, and Baidu's cities

Date: 2026-12-28

Two of Kyle's card answers of 2026-12-28: "Source the China paragraph" and
"Fill Baidu's city list".

## The China paragraph on the landscape page

The draft made about eight factual claims with no link, several with
figures. Every other number on the site has a source row, a date and a
tier. The rewrite keeps each claim that a source read on 2026-12-28
supports, links it, and states no figure:

- Baidu's RT6 build cost: Recode China AI.
- Pony.ai's breakeven across Guangzhou: eWeek, on the company's
  announcement of November 2025.
- WeRide's positive unit economics in Guangzhou, and Baidu's breakeven in
  one market: TechNode, December 3, 2026.
- The Wuhan outage of March 31, 2026 and the permit freeze: CnEVPost on
  Bloomberg's report. The resumption, and safety drivers back in some Wuhan
  cars: Automotive World.
- Apollo Go in Dubai on the Uber app: Baidu's own filing, on this site.
- WeRide in Abu Dhabi with Uber: IEEE Spectrum.
- Pony.ai in Zagreb and the European plan with Uber: CnEVPost on the
  company's statement of August 14, 2026.

Cut, because no source was found for them as written: Pony.ai's vehicle
cost as "a quarter to a fifth of Waymo's"; WeRide's Abu Dhabi operation
turning "operationally profitable"; Pony.ai operating in Doha, Singapore and
Seoul. Cut because they were figures: the ride counts, the build cost in
dollars, the size of the outage and of the European plan. The reader finds
each at the link.

Only the fallback draft changes. Text Kyle saves in Admin replaces it.

## Baidu's cities

The Baidu page lists three cities. Baidu's results release for the third
quarter of 2026, as furnished to the SEC (Form 6-K, Exhibit 99.1), states a
status for two more.

- **Hong Kong, entered.** Testing with no riders, entered as announced, as
  London and St. Gallen are. The city route's dry run confirmed the quote on
  the page.
- **Shenzhen, not entered.** The release reports "fully driverless
  operational rides" there, and the same sentence is an approved quote on
  this site's page for that filing. Over four dry runs the city route could
  not find the sentence word for word on the SEC page, most likely because
  of how the page's markup splits it. An entry is never written on a quote
  the route has not confirmed, so Shenzhen waits. The clean fix is to let
  the route confirm a quote against the stored copy of a filing already on
  file, as `set_metric_source` does. That is a change to the route and is
  not in this lane.

Baidu's own investor site would not let the route read its robots.txt, so
nothing was fetched from it.

Not entered: Beijing, Shanghai and Chongqing. The sources at hand name them
only inside a count of cities that also includes test cities, or are from
2022. Wuhan is left alone at Kyle's request.

## Checks

The voice check on the draft. The city file against the route's own rules
(`scripts/test-city-status.ts` reads every file in `data/cities`). A dry run
of the route before the write.
