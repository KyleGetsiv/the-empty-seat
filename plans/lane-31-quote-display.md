# Lane 31: earnings quotes that read wrongly on the page

Found on the second pass of `/earnings` and the profiles, 2026-12-26. Display only: no stored quote, type or figure changes.

## Problems

1. **A quote that begins mid-sentence looks like a mistake.** "third quarter, accounting for approximately 40% of total..." (Pony.ai), "targeting full coverage of the core urban areas..." (WeRide), "our newer businesses, ranging from Grocery..." (Amazon). Each is verbatim; the model took the clause that mattered. Print sets such a quote off with a leading ellipsis.
2. **A chip pair that contradicts itself.** "Revenue" beside "$7,500,000,000 operating loss" (Alphabet FY 2025): the model filed the mention under revenue and read an operating loss from it. "Other" beside "4,000,000 passenger trips cumulative trips".
3. **A unit said twice in different words.** "20,000 rides cumulative trips", "4,000,000 passenger trips cumulative trips".

## How

- `lib/prose.ts`: `opensMidSentence(quote)`: the first character that is a letter or digit is a lowercase letter. `MentionQuote` then prints "… " inside the opening quotation mark. The stored quote is untouched and still verbatim after the ellipsis.
- `lib/earnings-mentions.ts`: `chipTypeLabel(mentionType, metricSlug)`: where a figure was read and its metric names a kind (revenue, operating loss, capex, rides, fleet, cities), the kind chip follows the metric when the stored type is one of the three money types or "other". A stored type such as Guidance or Strategy is kept: it says something the metric does not.
- `figureWithLabel`: a unit that is a word for rides or trips is not repeated before "cumulative trips" or "weekly rides".

## Must not change

Stored rows. The counts in the disclosure table, which use the stored types. What is shown or hidden.

## Acceptance tests

In `scripts/test-prose.ts` and `scripts/test-methodology.ts`:
1. `opensMidSentence` is true for the three quotes above and for one that opens with a quotation mark then a lowercase letter; false for a capital, a digit, "iPhone"-style product names listed in the function, and an empty string.
2. `chipTypeLabel("revenue_reference", "operating_loss_usd")` is "Operating loss"; `("other", "cumulative_trips")` is "Rides"; `("forward_guidance", "fleet_size")` stays "Guidance"; no metric keeps the stored type.
3. `figureWithLabel(20000, "rides", "cumulative_trips")` is "20,000 cumulative trips"; `(4000000, "passenger trips", "cumulative_trips")` is "4,000,000 cumulative trips"; the existing expectations are unchanged.
4. `MentionQuote` calls both.
