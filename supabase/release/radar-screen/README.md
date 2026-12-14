# Opportunity Radar AI screening

Adds classifier columns to `radar_opportunities` and exposes them on `radar_opportunity_list`. Does not edit an earlier migration.

## What changed

- `screen_status` is `not_screened`, `relevant` or `rejected`. Existing rows stay `not_screened`.
- Fit score, category, reason, model and `screened_at` are stored only after a successful classification.
- `screen_override` is `restored` or `rejected`. Sales edit can set it. The model columns stay feed-owned.
- `screen_hidden` is generated. A restore shows the row. A user reject hides it. Otherwise a model rejection hides it.
- The open list hides `screen_hidden` rows. The AI rejected filter shows them.

## Pre-checks

`supabase/release/radar-screen/01-prechecks.sql`. Read only. Expect `screen_columns_absent`.

## Rollback

`supabase/rollbacks/20261214120000_radar_screen_down.sql`.

It restores the previous list view, guard and activity trigger, then drops the screening columns. Test it on TEST inside a transaction, then roll that transaction back so the forward migration stays applied.

## Env

Server only, in Vercel:

- `OPENAI_API_KEY`
- `OPENAI_SCREEN_MODEL` (optional, default `gpt-6-luna`)
- `OPENAI_SCREEN_CAP` (optional, default 40)
- `OPENAI_SCREEN_CONCURRENCY` (optional, default 4)

## Backfill

`npm run screen:radar` is a dry run. `--apply` calls OpenAI. The script refuses every project except TEST `jqdhkrlopmgbwbjebgxy`.

## Destructive steps

None in the forward migration. The rollback drops the new columns.
