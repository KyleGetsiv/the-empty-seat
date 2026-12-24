# Lane 4, step 1: regulator source check

Written 2026-12-24 by Claude. No code. `plans/lane-4-regulator-data.md` asks for this before any parser is written, and for the owner to see it.

## Summary

- **Texas DMV: usable.** A dated PDF, a few times a month, with a vehicle count per authorized company. It covers Waymo, Tesla, Zoox, Avride, May Mobility and Nuro.
- **California DMV: no fleet counts.** Its pages list who holds each permit and where they may operate. They give no number of vehicles. It cannot fill a fleet column.
- So the fleet comparison at launch can show one regulator column, "Authorized in Texas", beside the company-disclosed figure. It is a Texas number, not a national one, and it counts permission, not service.

## Texas DMV: Automated Motor Vehicle Authorization Program

- Index page: `https://www.txdmv.gov/AVprogram`. Links each report by date. Four are listed today: 2026-10-29, 2026-11-16, 2026-12-01, 2026-12-14.
- File: `https://www.txdmv.gov/sites/default/files/body-files/AV_Program_Report_MMDDYYYY.pdf`. The date is in the name, so reports are discovered from the index page, never by guessing names.
- Publisher: Texas Department of Motor Vehicles, Motor Carrier Division. Source line on the report: "TxDMV Texas Motor Carrier Credentialing System (TxMCCS)".
- Format: a text PDF. A title block, "Data as of: MM/DD/YYYY", a two-column list (company name, "Automated Motor Vehicles"), then "Total Companies" and "Total Automated Vehicles".
- Cadence: not stated. The four dates are 13 to 18 days apart.
- robots.txt (read 2026-12-24): one group for all agents. Neither `/AVprogram` nor `/sites/default/files/` is disallowed. No crawl delay stated; ours is 2 seconds.
- Terms: the page states none for the report. The site footer reads "© Texas Department of Motor Vehicles. All rights reserved." and links a disclaimer that was not read in this check. The figures are facts from a public record; the site would show the numbers with credit and a link, and would not republish the file.
- What a count means: **the report does not say.** The law (Senate Bill 2807, in force 2026-05-28) requires a company to hold an authorization before operating automated vehicles commercially, so the count is vehicles listed under a company's authorization. It is a permission. It is not vehicles in service, not vehicles carrying riders, and not vehicles running without a person aboard. The plan says to stop and report when a source does not say what its counts mean; this is that report. Proposed handling: the column is headed "Authorized in Texas" and its tooltip says exactly the above.
- It is all vehicle types. Trucking companies are on the same list (Aurora, Kodiak, Gatik). Only the site's operators are read; the rest are ignored by name, and an unknown name is reported, not dropped silently.

The 2026-12-14 report, operators the site tracks:

| Name on the report | Site operator | Vehicles |
|---|---|---|
| Tesla Robotaxi, LLC | Tesla | 2,295 |
| Waymo LLC | Waymo | 1,535 |
| Avride | Avride (emerging) | 344 |
| Zoox, Inc. | Zoox | 85 |
| Nuro Inc. dba Nuro | Nuro (emerging) | 47 |
| May Mobility Inc. | May Mobility (emerging) | 22 |

Report totals: 18 companies, 4,678 vehicles. The 2026-11-16 report had Tesla at 1,306 and Waymo at 1,321, so the series moves quickly. Names vary between reports ("Tesla Robotaxi, LLC dba Tesla Robotaxi, LLC" in November), so matching is on a normalized name with the "dba" tail removed.

Not covered: Baidu Apollo Go, Pony AI and WeRide do not operate in Texas. Their cell reads "not applicable", never zero.

## California DMV

- Page: `https://www.dmv.ca.gov/portal/vehicle-industry-services/autonomous-vehicles/autonomous-vehicle-testing-permit-holders/`. HTML, three lists.
  - Testing with a driver, as of 2026-11-17: 25 entities, including Tesla Robotaxi LLC, Waymo LLC, WeRide AI and Zoox Inc.
  - Driverless testing, updated 2026-11-05: includes Waymo, Zoox, WeRide AI and Nuro, with approved areas.
  - Deployment, as of 2026-12-17: Waymo, Zoox, Nuro and Mercedes-Benz, with approved areas.
- **No vehicle counts anywhere on the page.**
- robots.txt (read 2026-12-24): the permit pages are allowed. `/portal/wp-content/uploads/` is disallowed, and that is where the DMV keeps its PDF and spreadsheet files, so those are off limits to a scraper.
- Use: permit status by operator (who may test, test driverless, deploy) is a real regulator fact and belongs on operator profiles and city pages as a sourced status. That is a later lane. It does not belong in a fleet column.
- Annual disengagement and mileage reports: files under the disallowed path. Not fetched. For a later lane, by hand or with the DMV's permission.

## Already on the site

CPUC quarterly reports (California, Waymo's passenger service) are scraped today. They are the only California regulator figures with vehicle-level data, and only for permit holders that file.

## Decisions for the owner

1. Build the Texas parser and show "Authorized in Texas" as the regulator column in the fleet comparison.
2. Accept that California contributes no fleet count at launch (this is narrower than the plan's fallback, which assumed California had one).
3. Reading a PDF needs one new package for PDF text. The repo has none. It would be added in the parser pull request.

## Step 2, if approved

- A fixture cannot be saved from a session: this workspace cannot reach txdmv.gov. A manual, write-nothing GitHub Actions run fetches one report and saves it as the fixture.
- Parser: file in, rows of (operator, count, as-of date, "authorized in Texas") out. A parse with zero rows, a missing "Data as of" line, or totals that do not match the rows is an error.
- Published on arrival as `disclosed_metrics` rows with `source_tier = 'regulatory'` and a scope that says Texas, each with a `sources` row and the PDF in Storage. Never mixed into the worldwide fleet figure or its ranking.
- A scheduled job that finds no new report is normal; one that cannot read the index page fails loudly.
