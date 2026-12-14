# Opportunity Radar tender intake

Find a Tender no longer sends `stages`, which was hiding Procurement Act notices. Ingest fetches one-day slices, and screening runs in its own cron step.

## What changed

- Find a Tender uses `updatedFrom` and `updatedTo`, up to 12 pages a day. Contracts Finder still uses `stages`.
- Default lookback is 3 days. A 429 waits for `Retry-After`, twice at most.
- A capped or failed fetch sets `radar_runs.truncated` and `error_text`.
- `tenderUpdate`, `planningUpdate` and `tenderAmendment` update an existing row and do not insert one.
- One `ocid` is one row. Expired tenders are not inserted. Awards and notices with no deadline stay.
- Planning and preliminary market engagement notices show a Pre-market badge.
- CPV matching ignores trailing zeros. `45453100` counts only with a keyword.
- Settings gain the new CPV prefixes and keywords. `3742`, `3744` and `452122` are removed. Other saved values stay.
- The keyword cap is 80 so the longer list can be saved.
- Cron calls tenders, PlanIt, then screening separately. Each invocation allows 300 seconds. Screening does nothing without `OPENAI_API_KEY`.

## Pre-checks

`supabase/release/radar-tender-intake/01-prechecks.sql`. Read only. Expect `pre_market_absent`, `backfill_source_absent` and `keyword_cap_40`.

## Rollback

`supabase/rollbacks/20261214170657_radar_tender_intake_down.sql`.

It restores the previous keyword cap, CPV list and keywords, then drops `pre_market`. It also deletes `find-a-tender-backfill` rows from `radar_runs`. Opportunity rows stay.

Test it on TEST inside a transaction, then roll that transaction back so the forward migration stays applied.

## Backfill

```
npm run backfill:find-a-tender -- --env test
npm run backfill:find-a-tender -- --env test --apply
```

The script starts at 1 Nov 2026, skips days already recorded, and refuses production `betcmpiriodyqvwgnoip`. It does not run unless `--env test` is passed.

## TEST result

On `jqdhkrlopmgbwbjebgxy` only. Find a Tender rows went from 20 to 490 after a backfill from 1 Nov 2026 through 14 Dec 2026 (14,730 releases read, 44 days, no page cap). Active Lifestyles Stroud is stored once, as notice `105079-2026` / ocid `ocds-h6vhtk-07b3c2`, title "Active Lifestyles Stroud - Gym Refurbishment", deadline 4 Jan 2027, URL `https://www.find-tender.service.gov.uk/Notice/114677-2026`. 113 rows are marked pre-market.

The rollback was applied inside a transaction on TEST, restored the previous keywords, CPV codes, keyword cap and view, then the transaction was rolled back. The forward migration was applied after that.

## Destructive steps

None in the forward migration. The rollback deletes backfill run logs and drops `pre_market`.
