-- 0019_foreign_filing_forms.sql
-- Lane 3, part B (plans/lane-3-earnings-eight-companies.md).
--
-- Baidu, Pony.ai and WeRide are foreign private issuers: they report results
-- on Form 6-K and file an annual report on Form 20-F. earnings_events only
-- accepted the US forms, so their documents could not be stored. Mapping a
-- 6-K onto '8-K' was rejected: the type is shown publicly and must say what
-- the document is.
--
-- Widens the list of accepted event types by two. Every existing row already
-- satisfies the new rule; no row is changed and nothing is removed.
--
-- Safe to run twice.

alter table earnings_events drop constraint if exists earnings_events_event_type_check;
alter table earnings_events add constraint earnings_events_event_type_check
  check (event_type in
    ('10-K', '10-Q', '8-K', '6-K', '20-F',
     'earnings_call', 'shareholder_letter', 'investor_day', 'press_release'));
